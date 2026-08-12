import { NextRequest, NextResponse } from "next/server";
import { google } from "googleapis";
import { updateDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const code = url.searchParams.get("code");

    if (!code) {
      return NextResponse.json({ error: "No authorization code provided" }, { status: 400 });
    }

    const oauth2Client = new google.auth.OAuth2(
      process.env.YOUTUBE_CLIENT_ID || "MOCK_CLIENT_ID",
      process.env.YOUTUBE_CLIENT_SECRET || "MOCK_CLIENT_SECRET",
      process.env.NEXT_PUBLIC_BASE_URL ? `${process.env.NEXT_PUBLIC_BASE_URL}/api/auth/youtube/callback` : "http://localhost:3000/api/auth/youtube/callback"
    );

    let tokens;
    // Mock handling for development without real keys
    if (process.env.YOUTUBE_CLIENT_ID === "MOCK_CLIENT_ID" || !process.env.YOUTUBE_CLIENT_ID) {
      tokens = {
        access_token: "mock_access_token_123",
        refresh_token: "mock_refresh_token_456",
        expiry_date: Date.now() + 3600000
      };
    } else {
      const { tokens: realTokens } = await oauth2Client.getToken(code);
      tokens = realTokens;
    }

    updateDb((state) => {
      state.scheduleConfig.youtubeTokens = {
        access_token: tokens.access_token || undefined,
        refresh_token: tokens.refresh_token || undefined,
        expiry_date: tokens.expiry_date || undefined
      };
      state.scheduleConfig.postToYouTube = true;
    });

    return NextResponse.redirect(new URL("/?tab=settings", req.url));
  } catch (error: any) {
    console.error("OAuth error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
