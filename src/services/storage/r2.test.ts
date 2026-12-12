import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { deleteImageFromR2, extractR2ImageKey } from "./r2";

const { sendMock } = vi.hoisted(() => ({
  sendMock: vi.fn(),
}));

vi.mock("@/config/env", () => ({
  env: {
    R2_ACCOUNT_ID: "test-account-id",
    R2_ACCESS_KEY_ID: "test-access-key-id",
    R2_SECRET_ACCESS_KEY: "test-secret-access-key",
    R2_BUCKET_NAME: "cscl-test-bucket",
    R2_PUBLIC_URL: "https://cdn.cscl.gg/",
  },
}));

vi.mock("@aws-sdk/client-s3", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@aws-sdk/client-s3")>();

  return {
    ...actual,
    S3Client: class {
      send = sendMock;
    },
  };
});

describe("extractR2ImageKey", () => {
  it.each([
    {
      name: "a public URL with a trailing slash",
      baseUrl: "https://cdn.cscl.gg/",
    },
    {
      name: "a public URL without a trailing slash",
      baseUrl: "https://cdn.cscl.gg",
    },
  ])("extracts the image key for $name", ({ baseUrl }) => {
    const result = extractR2ImageKey(
      "https://cdn.cscl.gg/images/banner.png",
      baseUrl,
    );

    expect(result).toBe("images/banner.png");
  });

  it.each([
    {
      name: "a spoofed domain",
      publicUrl: "https://cdn.cscl.gg.evil.com/images/a.png",
    },
    {
      name: "an external URL",
      publicUrl: "https://images.example.com/images/a.png",
    },
    {
      name: "an unsupported prefix",
      publicUrl: "https://cdn.cscl.gg/backups/dump.sql",
    },
    {
      name: "a nested image path",
      publicUrl: "https://cdn.cscl.gg/images/sub/a.png",
    },
    {
      name: "a traversal filename",
      publicUrl: "https://cdn.cscl.gg/images/..",
    },
    {
      name: "a query suffix",
      publicUrl: "https://cdn.cscl.gg/images/a.png?download=1",
    },
    {
      name: "a hash suffix",
      publicUrl: "https://cdn.cscl.gg/images/a.png#preview",
    },
    {
      name: "an empty filename",
      publicUrl: "https://cdn.cscl.gg/images/",
    },
  ])("returns null for $name", ({ publicUrl }) => {
    const result = extractR2ImageKey(publicUrl);

    expect(result).toBeNull();
  });
});

describe("deleteImageFromR2", () => {
  beforeEach(() => {
    sendMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    "https://cdn.cscl.gg.evil.com/images/banner.png",
    "https://images.example.com/images/banner.png",
    "https://cdn.cscl.gg/backups/banner.png",
  ])("returns false without sending for a non-matching URL: %s", async (url) => {
    const result = await deleteImageFromR2(url);

    expect(result).toBe(false);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("sends a DeleteObjectCommand with the bucket, key, and abort signal", async () => {
    sendMock.mockResolvedValue(undefined);
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");

    const result = await deleteImageFromR2(
      "https://cdn.cscl.gg/images/banner.png",
    );

    expect(result).toBe(true);
    expect(timeoutSpy).toHaveBeenCalledWith(10000);
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({
        input: {
          Bucket: "cscl-test-bucket",
          Key: "images/banner.png",
        },
      }),
      expect.objectContaining({
        abortSignal: expect.any(AbortSignal),
      }),
    );
    expect(sendMock).toHaveBeenCalledWith(
      expect.any(DeleteObjectCommand),
      expect.anything(),
    );
  });

  it("returns false when sending rejects", async () => {
    sendMock.mockRejectedValue(new Error("R2 unavailable"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await deleteImageFromR2(
      "https://cdn.cscl.gg/images/banner.png",
    );

    expect(result).toBe(false);
    expect(console.error).toHaveBeenCalled();
  });
});
