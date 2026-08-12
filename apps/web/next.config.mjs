/** @type {import('next').NextConfig} */
const nextConfig = {
  // Standalone output keeps the Lambda/container escape hatch open (ADR-0007).
  output: "standalone",
};
export default nextConfig;
