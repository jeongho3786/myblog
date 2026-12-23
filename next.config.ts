import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // 어드민이 아닌 사용자에게 forbidden()으로 403 페이지를 보여주기 위해 필요
    authInterrupts: true,
  },
};

export default nextConfig;
