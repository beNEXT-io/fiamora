#!/usr/bin/env bash
#
# Creates (or re-finds) the Cognito user pool that backs sign-in, and prints the
# env values the app needs.
#
# A SCRIPT, NOT CDK OR OPENTOFU — deliberately. ADR-0007 says phase 0a infra
# stays to a handful of resources with no multi-environment ceremony, and this
# is one user pool and one app client. Infrastructure-as-code arrives with
# deployment, when there is more than one environment to keep in step.
#
# Idempotent: run it twice and it finds what it made the first time. It never
# deletes anything, and it never edits an existing pool's sign-in policy —
# printing what it found instead, so a re-run cannot quietly change how
# authentication works.
#
# Usage:  AWS_PROFILE=fiamora infra/cognito/setup.sh
#
set -euo pipefail

POOL_NAME="${POOL_NAME:-fiamora-dev}"
CLIENT_NAME="${CLIENT_NAME:-fiamora-web}"
REGION="${AWS_REGION:-eu-west-2}"

# eu-west-2 (London) is not a default — it is the whole point. ADR-0008 chose
# Cognito for UK residency of identity data, which is the FCA/DPIA story.
if [[ "$REGION" != eu-west-2 ]]; then
  echo "Refusing to run outside eu-west-2 (got '$REGION')." >&2
  echo "ADR-0008 chose Cognito for UK data residency; another region gives that up." >&2
  exit 1
fi

aws() { command aws --region "$REGION" "$@"; }

echo "account: $(aws sts get-caller-identity --query Account --output text)"
echo "region:  $REGION"
echo

# --max-results is the PAGE size, not a cap: the CLI follows NextToken and
# aggregates before --query runs. That matters because Cognito permits duplicate
# pool names, so a truncated listing would miss an existing pool and cheerfully
# create a second one with the same name.
pool_id="$(aws cognito-idp list-user-pools --max-results 60 \
  --query "UserPools[?Name=='${POOL_NAME}'].Id | [0]" --output text)"

if [[ "$pool_id" == "None" || -z "$pool_id" ]]; then
  echo "creating user pool ${POOL_NAME}..."
  # ESSENTIALS, not LITE: choice-based sign-in (USER_AUTH) — and therefore
  # EMAIL_OTP — is not available on LITE. Passkeys need it too, so the
  # fast-follow costs no further change here.
  #
  # PASSWORD appears in AllowedFirstAuthFactors because Cognito REFUSES to
  # create a pool without it:
  #
  #   InvalidParameterException: Password should be configured as one of the
  #   allowed first auth factors.
  #
  # It is a constraint, not a choice — and the obvious mitigation does NOT
  # work, so do not assume it does. ALLOW_USER_AUTH alone permits
  # username-password and SRP as well as passwordless; AWS documents it as
  # covering all of them "without other ExplicitAuthFlows permitting them". So
  # anyone holding COGNITO_CLIENT_SECRET can sign in with USER_AUTH + PASSWORD
  # through this very client.
  #
  # What actually stands in the way is that nobody knows any password: they are
  # random and never revealed. That is weakened by the runtime holding
  # AdminSetUserPassword for enrolment, so a leaked runtime credential could set
  # one and then use it. Recorded in ADR-0008 as the reason enrolment belongs
  # out of the request path before production.
  #
  # Worth re-checking when Cognito allows a pool without a PASSWORD factor.
  pool_id="$(aws cognito-idp create-user-pool \
    --pool-name "$POOL_NAME" \
    --user-pool-tier ESSENTIALS \
    --policies 'PasswordPolicy={MinimumLength=20},SignInPolicy={AllowedFirstAuthFactors=[EMAIL_OTP,PASSWORD]}' \
    --username-attributes email \
    --auto-verified-attributes email \
    --mfa-configuration OFF \
    --email-configuration EmailSendingAccount=COGNITO_DEFAULT \
    --schema 'Name=email,AttributeDataType=String,Required=true,Mutable=true' \
    --query 'UserPool.Id' --output text)"
  echo "  created ${pool_id}"
else
  echo "found existing user pool ${pool_id} — leaving its configuration alone"
fi

client_id="$(aws cognito-idp list-user-pool-clients --user-pool-id "$pool_id" --max-results 60 \
  --query "UserPoolClients[?ClientName=='${CLIENT_NAME}'].ClientId | [0]" --output text)"

if [[ "$client_id" == "None" || -z "$client_id" ]]; then
  echo "creating app client ${CLIENT_NAME}..."
  # WITH a secret: this client lives in our server-side BFF, never in a browser,
  # so it is a confidential client and should prove it is us.
  #
  # ALLOW_USER_AUTH is the choice-based flow that carries EMAIL_OTP.
  #
  # PreventUserExistenceErrors=LEGACY is pinned deliberately, against the
  # security-recommended default. The provider enrols someone on first sign-in,
  # and it needs to be told the user does not exist to do it. With ENABLED,
  # Cognito returns NotAuthorizedException instead and nobody would ever be
  # enrolled — every new visitor told a code was on its way, forever. The
  # provider also treats NotAuthorizedException as "unknown user" so a client
  # recreated by hand still works, but this is the setting it is built for.
  #
  # The usual reason to prefer ENABLED — not leaking whether an account exists —
  # does not apply here: the application never surfaces the difference, because
  # every address is enrolled on demand.
  client_id="$(aws cognito-idp create-user-pool-client \
    --user-pool-id "$pool_id" \
    --client-name "$CLIENT_NAME" \
    --generate-secret \
    --explicit-auth-flows ALLOW_USER_AUTH ALLOW_REFRESH_TOKEN_AUTH \
    --prevent-user-existence-errors LEGACY \
    --query 'UserPoolClient.ClientId' --output text)"
  echo "  created ${client_id}"
else
  echo "found existing app client ${client_id}"
fi

client_secret="$(aws cognito-idp describe-user-pool-client \
  --user-pool-id "$pool_id" --client-id "$client_id" \
  --query 'UserPoolClient.ClientSecret' --output text)"

if [[ "$client_secret" == "None" || -z "$client_secret" ]]; then
  echo "App client ${client_id} has no secret — the provider needs one." >&2
  echo "Delete it and re-run, or point CLIENT_NAME at a client created with --generate-secret." >&2
  exit 1
fi

# Written to a file with restrictive permissions rather than echoed. Printing a
# client secret puts it in scrollback, in shell history, and in the CI log of
# whoever runs this next.
out="${OUTPUT_FILE:-infra/cognito/.env.generated}"
(
  umask 077
  cat > "$out" <<CONFIG
AUTH_PROVIDER=cognito
AWS_REGION=${REGION}
AWS_PROFILE=${AWS_PROFILE:-}
COGNITO_USER_POOL_ID=${pool_id}
COGNITO_CLIENT_ID=${client_id}
COGNITO_CLIENT_SECRET=${client_secret}
CONFIG
)

cat <<DONE

Wrote ${out} (mode 600, gitignored). Append it to apps/web/.env:

  cat ${out} >> apps/web/.env

The client secret is a REAL secret even though this is a dev pool.
DONE
