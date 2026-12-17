import type { Metadata } from "next";
import "./styles.css";

export const metadata: Metadata = {
  title: "SkillBind · Reviewed skills for the way you build",
  description:
    "An open source CLI that matches your project stack to reviewed coding agent skills, explains every recommendation, and previews every file before you approve it.",
  applicationName: "SkillBind",
  openGraph: {
    title: "SkillBind · Know what your agent is told",
    description:
      "Reviewed coding-agent skills for your project stack, previewed before anything is written. Local first, open source and in pre-release.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
