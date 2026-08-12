import { NextResponse } from "next/server";
import { loadTrainingData, saveTrainingData, trainModel, ClipFeatures } from "@/lib/training";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const features: ClipFeatures = body.features;
    const liked: boolean = body.liked;

    if (!features) {
      return NextResponse.json({ error: "Missing features" }, { status: 400 });
    }

    // Load existing training data
    const trainingData = loadTrainingData();
    
    // Add new data point (1 for liked, 0 for disliked)
    trainingData.push({
      input: features,
      output: { viral: liked ? 1 : 0 }
    });

    // Save and re-train the model in the background
    saveTrainingData(trainingData);
    
    // Asynchronously train the model so we don't block the API response
    setTimeout(() => {
      console.log(`[Neural Net] Retraining model on ${trainingData.length} samples...`);
      trainModel(trainingData);
      console.log("[Neural Net] Training complete. Engine is now smarter.");
    }, 100);

    return NextResponse.json({ success: true, message: "Feedback received, neural network updated." });
  } catch (error: any) {
    console.error("Feedback error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
