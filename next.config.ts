import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  experimental: {
    // Los PDF de WinPerfil y los adjuntos de ventas se suben por Server Actions (máximo 15 MB)
    serverActions: { bodySizeLimit: '16mb' },
    proxyClientMaxBodySize: '16mb',
  },
}

export default nextConfig
