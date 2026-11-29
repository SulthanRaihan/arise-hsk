"use client";
import { createAuthClient } from "better-auth/react";

// Same origin: /api/auth/* is proxied to the API by next.config rewrites (Caddy in production)
export const authClient = createAuthClient();
export const { useSession, signIn, signUp, signOut } = authClient;
