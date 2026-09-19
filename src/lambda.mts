/**
 * AWS Lambda handler for yt-sub-digest.
 *
 * - Syncs persistent data (SQLite DB, JSON config files) from S3 → /tmp
 * - Runs the digest pipeline
 * - Syncs updated data + reports back to S3
 * - Implements the Lambda Runtime API protocol directly (Bun has no native adapter)
 */
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { mkdir, readdir, readFile, writeFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { runDigest } from "./jobs/run-digest.mjs";
import { logger } from "./config/logger.mjs";

const RUNTIME_API = process.env["AWS_LAMBDA_RUNTIME_API"]!;
const BUCKET = process.env["DATA_BUCKET"]!;

const s3 = new S3Client({});

async function syncFromS3(): Promise<void> {
  await mkdir("/tmp/data", { recursive: true });
  await mkdir("/tmp/reports", { recursive: true });

  const response = await s3.send(
    new ListObjectsV2Command({ Bucket: BUCKET, Prefix: "data/" }),
  );

  for (const obj of response.Contents ?? []) {
    if (!obj.Key || obj.Key.endsWith("/")) continue;

    const localPath = join("/tmp", obj.Key);
    const getResponse = await s3.send(
      new GetObjectCommand({ Bucket: BUCKET, Key: obj.Key }),
    );
    const bytes = await getResponse.Body!.transformToByteArray();
    await writeFile(localPath, bytes);
    logger.info(`S3 → ${localPath}`);
  }
}

async function syncToS3(): Promise<void> {
  for (const dir of ["/tmp/data", "/tmp/reports"]) {
    const prefix = dir === "/tmp/data" ? "data/" : "reports/";

    let files: string[];
    try {
      files = await readdir(dir);
    } catch {
      continue;
    }

    for (const file of files) {
      const filePath = join(dir, file);
      const fileStat = await stat(filePath);
      if (!fileStat.isFile()) continue;

      const body = await readFile(filePath);
      await s3.send(
        new PutObjectCommand({
          Bucket: BUCKET,
          Key: `${prefix}${file}`,
          Body: body,
        }),
      );
      logger.info(`${filePath} → s3://${BUCKET}/${prefix}${file}`);
    }
  }
}

// Lambda Runtime API loop
while (true) {
  const next = await fetch(
    `http://${RUNTIME_API}/2018-06-01/runtime/invocation/next`,
  );
  const requestId = next.headers.get("Lambda-Runtime-Aws-Request-Id")!;

  try {
    process.chdir("/tmp");
    await syncFromS3();
    await runDigest();
    await syncToS3();

    await fetch(
      `http://${RUNTIME_API}/2018-06-01/runtime/invocation/${requestId}/response`,
      {
        method: "POST",
        body: JSON.stringify({ statusCode: 200, body: "Digest complete" }),
      },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error(`Lambda handler failed: ${message}`);

    try {
      await syncToS3();
    } catch {
      /* best-effort sync on failure */
    }

    await fetch(
      `http://${RUNTIME_API}/2018-06-01/runtime/invocation/${requestId}/error`,
      {
        method: "POST",
        body: JSON.stringify({ errorMessage: message, errorType: "DigestError" }),
      },
    );
  }
}
