import { z } from "zod";

const DEFAULT_CSCL_OPEN_API_URL = "https://api.nvassiljev.com/cscl/v1/open";

// An empty line such as `KEY=""` in a .env file counts as "not set"
const blankToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim().length === 0 ? undefined : value;

const optionalSecret = z.preprocess(
  blankToUndefined,
  z.string().trim().min(1).optional(),
);

// This file defines the environment variable schema using Zod and validates the environment variables at runtime. It ensures that all required environment variables are present and correctly formatted, throwing an error if any validation fails.
const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  NEXT_PUBLIC_APP_URL: z.url("NEXT_PUBLIC_APP_URL must be a valid URL"),
  DATABASE_URL: z
    .string()
    .trim()
    .regex(
      /^(mysql|mariadb):\/\//,
      "DATABASE_URL must start with mysql:// or mariadb://",
    ),
  R2_ACCOUNT_ID: z.string().min(1, "R2_ACCOUNT_ID is required"),
  R2_ACCESS_KEY_ID: z.string().min(1, "R2_ACCESS_KEY_ID is required"),
  R2_SECRET_ACCESS_KEY: z.string().min(1, "R2_SECRET_ACCESS_KEY is required"),
  R2_BUCKET_NAME: z.string().min(1, "R2_BUCKET_NAME is required"),
  R2_PUBLIC_URL: z.url("R2_PUBLIC_URL must be a valid HTTPS URL"),
  DISCORD_WEBHOOK_URL: z
    .string()
    .trim()
    .regex(
      /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/[^/\s]+\/[^/\s]+$/,
      "DISCORD_WEBHOOK_URL must be a valid Discord webhook URL",
    ),
  DISCORD_WEBHOOKS: z
    .string()
    .trim()
    .default("{}") // if the variable is empty, treat it as an empty JSON object
    .transform((raw, ctx): unknown => {
      const normalized = raw.length === 0 ? "{}" : raw;
      let parsed: unknown;
      try {
        parsed = JSON.parse(normalized);
      } catch {
        ctx.addIssue({
          code: "custom",
          message: "DISCORD_WEBHOOKS must be valid JSON",
        });
        return {};
      }
      return parsed;
    })
    // check that the parsed value is an object with string keys and string values
    .pipe(
      z.record(
        z.string().min(1),
        z
          .string()
          .trim()
          .regex(
            /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/[^/\s]+\/[^/\s]+$/,
            "Each value in DISCORD_WEBHOOKS must be a valid Discord webhook URL",
          ),
      ),
    ),
  TELEGRAM_BOT_TOKEN: z
    .string()
    .trim()
    .regex(
      /^\d+:[A-Za-z0-9_-]+$/,
      "TELEGRAM_BOT_TOKEN must match format <bot_id>:<secret>",
    ),
  TELEGRAM_CHAT_ID: z
    .string()
    .trim()
    .regex(
      /^(@[A-Za-z0-9_]+|-?\d+)$/,
      "TELEGRAM_CHAT_ID must be @channel_username or numeric chat ID (e.g. -100...)",
    ),
  CSCL_OPEN_API_URL: z.preprocess(
    blankToUndefined,
    z
      .url("CSCL_OPEN_API_URL must be a valid URL")
      .default(DEFAULT_CSCL_OPEN_API_URL)
      .transform((url) => url.replace(/\/+$/, "")),
  ),
  // Optional so local dev, tests and CI builds run without the secret; the SITE adapter reports it when missing
  CSCL_OPEN_API_KEY: z.preprocess(
    blankToUndefined,
    z.string().trim().min(1).optional(),
  ),
  // Optional for the same reason; the TWITTER adapter reports them when missing
  BUFFER_API_KEY: optionalSecret,
  BUFFER_ORGANIZATION_ID: optionalSecret,
  BUFFER_X_CHANNEL_ID: optionalSecret,
  X_CLIENT_ID: optionalSecret,
  X_CLIENT_SECRET: optionalSecret,
  // Token file written by `npm run x:auth` and rotated by the TWITTER adapter
  X_OAUTH_TOKEN_PATH: z.preprocess(
    blankToUndefined,
    z.string().trim().min(1).default(".data/x-oauth.json"),
  ),
});

// Infer the TypeScript type from the Zod schema for better type safety throughout the application.
export type EnvConfig = z.infer<typeof envSchema>;

// Validate the environment variables against the schema and throw an error if validation fails.
const parsedEnv = envSchema.safeParse(process.env);

// If the validation fails, log the issues and throw an error to prevent the application from running with invalid configuration.
if (!parsedEnv.success) {
  console.error("Invalid environment variables:", parsedEnv.error.issues);
  throw new Error("Invalid environment configuration. Check your .env file.");
}

export const env: EnvConfig = parsedEnv.data;
