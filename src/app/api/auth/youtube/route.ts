import { NextRequest, NextResponse } from "next/server";
import { google } from "googleapis";

const oauth2Client = new google.auth.OAuth2(
  process.env.YOUTUBE_CLIENT_ID || "MOCK_CLIENT_ID",
  process.env.YOUTUBE_CLIENT_SECRET || "MOCK_CLIENT_SECRET",
  process.env.NEXT_PUBLIC_BASE_URL ? `${process.env.NEXT_PUBLIC_BASE_URL}/api/auth/youtube/callback` : "http://localhost:3000/api/auth/youtube/callback"
);

export async function GET(req: NextRequest) {
  const scopes = [
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/youtube"
  ];

  const url = oauth2Client.generateAuthUrl({
    access_type: "offline",
    scope: scopes,
    prompt: "consent"
  });

  return NextResponse.redirect(url);
}
