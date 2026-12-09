import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Web Note - 개인용 메모 워크스페이스",
    short_name: "Web Note",
    description: "PC와 모바일에서 실시간으로 동기화되는 개인용 쪽지함",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0f766e",
    icons: [
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
    ],
  };
}