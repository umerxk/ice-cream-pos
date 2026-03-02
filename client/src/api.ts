export const API_BASE =
  (typeof process !== "undefined" && (process as any).env?.REACT_APP_API_URL) ||
  "http://localhost:5003";
