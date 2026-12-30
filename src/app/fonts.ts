import { Anton, Archivo } from "next/font/google";

// Downloaded at build time and served by the app itself: no visitor's browser asks Google for them.
const anton = Anton({ subsets: ["latin"], weight: "400", variable: "--font-anton" });
const archivo = Archivo({ subsets: ["latin"], variable: "--font-archivo" });

/** For <html>. theme.css decides where each one goes. */
export const fontVariables = `${anton.variable} ${archivo.variable}`;
