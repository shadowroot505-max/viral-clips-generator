import cv2
import sys
import json

def detect_faces(video_path):
    # Load the pre-trained Haar Cascade classifier for face detection
    face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
    
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        print(json.dumps({"error": "Could not open video file"}))
        sys.exit(1)
        
    fps = cap.get(cv2.CAP_PROP_FPS)
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    
    # We will sample 1 frame every 0.5 seconds
    sample_rate = max(1, int(fps * 0.5))
    
    detections = []
    
    frame_count = 0
    while True:
        ret, frame = cap.read()
        if not ret:
            break
            
        if frame_count % sample_rate == 0:
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            # Detect faces
            faces = face_cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5, minSize=(30, 30))
            
            if len(faces) > 0:
                # Get the largest face
                largest_face = max(faces, key=lambda rect: rect[2] * rect[3])
                x, y, w, h = largest_face
                
                # Calculate center of the face
                center_x = x + w / 2
                center_y = y + h / 2
                
                # Calculate pan coordinates for a 9:16 crop (1080x1920 scaled to fit height)
                # If original is 1920x1080, target crop is roughly 607x1080
                target_w = int(height * 9 / 16)
                
                # Keep within bounds
                crop_x = max(0, min(center_x - target_w / 2, width - target_w))
                
                detections.append({
                    "time": round(frame_count / fps, 2),
                    "crop_x": int(crop_x),
                    "center_x": int(center_x)
                })
                
        frame_count += 1
        
    cap.release()
    
    # Smooth the trajectory (simple moving average)
    if len(detections) > 0:
        window_size = 3
        smoothed = []
        for i in range(len(detections)):
            start = max(0, i - window_size)
            end = min(len(detections), i + window_size + 1)
            avg_x = sum([d["crop_x"] for d in detections[start:end]]) / (end - start)
            
            detections[i]["smoothed_x"] = int(avg_x)
            
    print(json.dumps({
        "width": width,
        "height": height,
        "target_w": int(height * 9 / 16),
        "target_h": height,
        "detections": detections
    }))

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Video path required"}))
        sys.exit(1)
    
    detect_faces(sys.argv[1])
