import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { ConvexClientProvider } from "./ConvexClientProvider";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "LendLoop",
  description: "Borrow what you need. Lend what you don't.",
};

// Clerk's own screens otherwise name the app "My Application".
const clerkText = {
  signIn: { start: { title: "Sign in to LendLoop" }, emailCode: { subtitle: "to continue to LendLoop" } },
  signUp: { start: { title: "Create your LendLoop account" }, emailCode: { subtitle: "to continue to LendLoop" } },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <ClerkProvider localization={clerkText}>
      <html lang="en" className={inter.variable}>
        <body>
          <ConvexClientProvider>{children}</ConvexClientProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
