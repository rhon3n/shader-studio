import type { NextConfig } from "next";

const extraAllowedDevOrigins =
  process.env.NEXT_ALLOWED_DEV_ORIGINS?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean) ?? [];

const isGithubPages = process.env.GITHUB_PAGES === "true";
const githubPagesBasePath = "/shader-studio";

const nextConfig: NextConfig = {
  allowedDevOrigins: [
    "127.0.0.1",
    "100.*.*.*",
    "*.ts.net",
    "**.ts.net",
    ...extraAllowedDevOrigins,
  ],
  assetPrefix: isGithubPages ? githubPagesBasePath : undefined,
  basePath: isGithubPages ? githubPagesBasePath : undefined,
  output: isGithubPages ? "export" : undefined,
};

export default nextConfig;
