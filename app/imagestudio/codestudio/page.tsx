import type { Metadata } from "next";
import { CodeWorkspace } from "./workspace";

export const metadata: Metadata = {
  alternates: { canonical: "/imagestudio/codestudio" },
  title: "Code Studio · Afterframe",
  description: "Turn your code into beautiful, share-ready images.",
  robots: { index: false, follow: true },
};

export default function CodeStudioPage() {
  return <CodeWorkspace />;
}
