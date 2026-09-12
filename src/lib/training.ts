import * as brain from 'brain.js';
import fs from 'fs';
import path from 'path';

// Define the shape of our input data
export interface ClipFeatures {
  [key: string]: number;
  audioSpikeCount: number;
  motionScore: number;
  faceCount: number;
  duration: number;
}

const MODEL_PATH = path.join(process.cwd(), 'data', 'nn_model.json');
const TRAINING_DATA_PATH = path.join(process.cwd(), 'data', 'training_data.json');

// Initialize the neural network
let net = new brain.NeuralNetwork({ hiddenLayers: [4, 4] });

// Load existing model if it exists
export function loadModel() {
  try {
    if (fs.existsSync(MODEL_PATH)) {
      const modelData = fs.readFileSync(MODEL_PATH, 'utf-8');
      net.fromJSON(JSON.parse(modelData));
      console.log('Neural Network model loaded.');
    } else {
      console.log('No existing model found, starting fresh.');
      // Initialize with dummy data so it can run before user likes anything
      trainModel([
        { input: { audioSpikeCount: 0.1, motionScore: 0.2, faceCount: 0.1, duration: 0.5 }, output: { viral: 0 } },
        { input: { audioSpikeCount: 0.8, motionScore: 0.7, faceCount: 0.8, duration: 0.8 }, output: { viral: 1 } },
      ]);
    }
  } catch (err) {
    console.error('Error loading model:', err);
  }
}

export function saveModel() {
  try {
    const dir = path.dirname(MODEL_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(MODEL_PATH, JSON.stringify(net.toJSON()));
  } catch (err) {
    console.error('Error saving model:', err);
  }
}

export function saveTrainingData(data: { input: ClipFeatures, output: { viral: number } }[]) {
  try {
    const dir = path.dirname(TRAINING_DATA_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(TRAINING_DATA_PATH, JSON.stringify(data));
  } catch (err) {
    console.error('Error saving training data:', err);
  }
}

export function loadTrainingData(): { input: ClipFeatures, output: { viral: number } }[] {
  try {
    if (fs.existsSync(TRAINING_DATA_PATH)) {
      const data = fs.readFileSync(TRAINING_DATA_PATH, 'utf-8');
      return JSON.parse(data);
    }
  } catch (err) {
    console.error('Error loading training data:', err);
  }
  return [];
}

export function trainModel(data: { input: ClipFeatures, output: { viral: number } }[]) {
  net.train(data, {
    iterations: 2000,
    errorThresh: 0.005,
    log: true,
    logPeriod: 500,
    learningRate: 0.3
  });
  saveModel();
}

export function predictViralScore(features: ClipFeatures): number {
  try {
    const result = net.run(features) as { viral: number };
    return result.viral || 0;
  } catch (e) {
    return 0; // Model might not be fully initialized
  }
}

// Call on startup
loadModel();
