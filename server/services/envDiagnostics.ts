const ENVIRONMENT_VARIABLES = [
  "CHESSCOM_USERNAME",
  "IMPORT_SECRET",
  "CRON_SECRET",
  "BLOB_READ_WRITE_TOKEN",
  "BLOB_STORE_ID",
  "VERCEL_OIDC_TOKEN",
  "VERCEL_ENV",
  "VERCEL_URL"
] as const;

const SECRET_VARIABLES = new Set<string>([
  "BLOB_READ_WRITE_TOKEN",
  "VERCEL_OIDC_TOKEN",
  "CRON_SECRET"
]);

export function getEnvironmentDiagnostics() {
  return ENVIRONMENT_VARIABLES.map(name => {
    const value = process.env[name];
    const present = typeof value === "string" && value.length > 0;
    return {
      name,
      present,
      length: present ? value.length : 0,
      suffix: present && !SECRET_VARIABLES.has(name) ? value.slice(-5) : null
    };
  });
}
