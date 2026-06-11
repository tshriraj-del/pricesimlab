/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The Python API lives in /api/* and is served by Vercel's Python runtime
  // (wired via vercel.json rewrites). No Next.js rewrite needed in production.
};

module.exports = nextConfig;
