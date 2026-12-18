import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Mpho's Cycle",
    short_name: 'Cycle',
    start_url: '/',
    display: 'standalone',
    background_color: '#FFF4F6',
    theme_color: '#D6336C',
    icons: [
      { src: '/mpho.png', sizes: '192x192', type: 'image/png' },
      { src: '/mpho.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
