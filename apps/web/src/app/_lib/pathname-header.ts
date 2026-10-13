/**
 * The request header the middleware sets on every request it passes and the
 * desk's shell reads (SPEC-0005 W3 §4.1): the request's pathname, so the
 * layout — which Next hands `params` and nothing else — can render the
 * current page's word as text. One name, written once, for the writer and
 * the reader.
 */
export const PATHNAME_HEADER = "x-fiamora-pathname";
