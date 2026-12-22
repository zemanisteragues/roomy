const port = Number(process.env.ROAM_API_PORT || 8156);
export default {
  devIndicators: false,
  reactStrictMode: true,
  async rewrites() {
    return [{ source: '/service/:path*', destination: `http://127.0.0.1:${port}/:path*` }];
  },
};
