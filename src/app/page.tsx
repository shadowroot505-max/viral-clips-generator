"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { 
  UploadCloud, Loader2, Download, BrainCircuit, Cpu, Type, Sparkles, Moon, Sun, 
  Play, X, Scissors, Check, LayoutDashboard, ListVideo, Library, Settings as SettingsIcon, 
  Menu, FileVideo, Plus, Video, Wand2
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

type Tab = "dashboard" | "create" | "queue" | "library" | "settings";
type CaptionStyle = "none" | "bold" | "boxed" | "minimal";

interface QueueItem {
  id: string;
  filename: string;
  originalName: string;
  status: "pending" | "processing" | "done" | "failed";
  progress: number;
  message: string;
  addedAt?: number;
}

export default function Home() {
  const [activeTab, setActiveTab] = useState<Tab>("dashboard");
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  // ── Manual Create State ──
  const [createFile, setCreateFile] = useState<File | null>(null);
  const [createMode, setCreateMode] = useState<"ai" | "engine">("engine");
  const [createCaptionStyle, setCreateCaptionStyle] = useState<CaptionStyle>("bold");
  const [createEnhance, setCreateEnhance] = useState(true);
  const [createPlatform, setCreatePlatform] = useState("vertical");
  const [createQuality, setCreateQuality] = useState("standard");
  const [createAutoZoom, setCreateAutoZoom] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processProgress, setProcessProgress] = useState("");
  const [generatedClips, setGeneratedClips] = useState<{ url: string; reason: string }[]>([]);
  const [createError, setCreateError] = useState<string | null>(null);

  // ── Automation Queue State ──
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  
  // ── Library State ──
  const [clips, setClips] = useState<{ id: string; url: string; reason: string }[]>([]);
  
  // ── Schedule Config State ──
  const [scheduleDays, setScheduleDays] = useState<number[]>([1]);
  const [scheduleTime, setScheduleTime] = useState("08:00");
  const [postToYouTube, setPostToYouTube] = useState(false);
  const [isYoutubeConnected, setIsYoutubeConnected] = useState(false);
  const [postToTikTok, setPostToTikTok] = useState(false);
  const [isTiktokConnected, setIsTiktokConnected] = useState(false);
  const [postToInstagram, setPostToInstagram] = useState(false);
  const [isInstagramConnected, setIsInstagramConnected] = useState(false);

  // ── Global Settings State ──
  const [mode, setMode] = useState<"ai" | "engine">("engine");
  const [captionStyle, setCaptionStyle] = useState("bold");
  const [platform, setPlatform] = useState("vertical");
  const [enhance, setEnhance] = useState(true);
  const [quality, setQuality] = useState("standard");
  const [watermark, setWatermark] = useState("");
  const [autoZoom, setAutoZoom] = useState(false);

  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);

  // ── Polling ──
  useEffect(() => {
    const fetchQueue = async () => {
      try {
        const res = await fetch('/api/queue');
        if (res.ok) {
          const data = await res.json();
          setQueue(data.queue || []);
        }
      } catch (err) {}
    };

    const fetchSettings = async () => {
      try {
        const res = await fetch('/api/settings');
        if (res.ok) {
          const data = await res.json();
          if (data.scheduleConfig) {
            setScheduleDays(data.scheduleConfig.daysOfWeek);
            setScheduleTime(data.scheduleConfig.time);
            setPostToYouTube(data.scheduleConfig.postToYouTube);
            setIsYoutubeConnected(!!data.scheduleConfig.youtubeTokens?.access_token);
            setPostToTikTok(data.scheduleConfig.postToTikTok);
            setIsTiktokConnected(!!data.scheduleConfig.tiktokTokens?.access_token);
            setPostToInstagram(data.scheduleConfig.postToInstagram);
            setIsInstagramConnected(!!data.scheduleConfig.instagramTokens?.access_token);
          }
          if (data.globalSettings) {
            setMode(data.globalSettings.mode);
            setCaptionStyle(data.globalSettings.captionStyle);
            setPlatform(data.globalSettings.platform);
            setEnhance(data.globalSettings.enhance);
            setQuality(data.globalSettings.quality);
            setWatermark(data.globalSettings.watermark);
            setAutoZoom(data.globalSettings.autoZoom);
          }
        }
      } catch (err) {}
    };

    fetchSettings();
    fetchQueue();
    const interval = setInterval(fetchQueue, 3000);
    return () => clearInterval(interval);
  }, []);

  // ── Save Settings ──
  const saveSettings = async () => {
    setToast({ message: "Saving settings...", type: "info" });
    try {
      await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scheduleConfig: {
            daysOfWeek: scheduleDays, time: scheduleTime,
            postToYouTube, postToTikTok, postToInstagram
          },
          globalSettings: { mode, captionStyle, platform, enhance, quality, watermark, autoZoom }
        })
      });
      setToast({ message: "Settings saved successfully!", type: "success" });
    } catch (err) {
      setToast({ message: "Failed to save settings.", type: "error" });
    }
  };

  // ── Manual Create: Drag & Drop ──
  const handleCreateDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile && droppedFile.type.startsWith("video/")) {
      setCreateFile(droppedFile);
      setCreateError(null);
    } else {
      setCreateError("Please upload a valid video file.");
    }
  };

  const handleCreateFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile && selectedFile.type.startsWith("video/")) {
      setCreateFile(selectedFile);
      setCreateError(null);
    }
  };

  // ── Manual Create: Process Video via SSE ──
  const processVideo = async () => {
    if (!createFile) return;
    setIsProcessing(true);
    setCreateError(null);
    setGeneratedClips([]);
    setProcessProgress(createMode === "engine" ? "Running heuristic algorithms..." : "AI is analyzing your video...");

    const formData = new FormData();
    formData.append("video", createFile);
    formData.append("mode", createMode);
    formData.append("captionStyle", createCaptionStyle);
    formData.append("platform", createPlatform);
    formData.append("enhance", createEnhance.toString());
    formData.append("quality", createQuality);
    formData.append("autoZoom", createAutoZoom.toString());

    try {
      const response = await fetch("/api/process-video", { method: "POST", body: formData });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to process video");
      }

      // Read SSE stream
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (reader) {
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";
          for (const line of lines) {
            if (line.startsWith("data: ")) {
              try {
                const evt = JSON.parse(line.slice(6));
                if (evt.message) setProcessProgress(evt.message);
                if (evt.step === "done" && evt.clips) {
                  setGeneratedClips(evt.clips);
                }
                if (evt.step === "error") {
                  throw new Error(evt.message);
                }
              } catch (parseErr: any) {
                if (parseErr.message && !parseErr.message.includes("JSON")) throw parseErr;
              }
            }
          }
        }
      }
    } catch (err: any) {
      setCreateError(err.message || "An unexpected error occurred.");
    } finally {
      setIsProcessing(false);
      setProcessProgress("");
    }
  };

  // ── Queue Upload ──
  const handleQueueFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setIsUploading(true);
    setToast({ message: `Uploading ${files.length} videos...`, type: "info" });

    const formData = new FormData();
    for (let i = 0; i < files.length; i++) {
      formData.append("video", files[i]);
    }

    try {
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      if (res.ok) {
        const data = await res.json();
        setQueue(data.queue);
        setToast({ message: "Videos added to queue!", type: "success" });
        if (activeTab !== "queue") setActiveTab("queue");
      } else {
        setToast({ message: "Upload failed.", type: "error" });
      }
    } catch (err) {
      setToast({ message: "Upload failed.", type: "error" });
    } finally {
      setIsUploading(false);
    }
  };

  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const toggleDay = (dayIndex: number) => {
    setScheduleDays(prev => prev.includes(dayIndex) ? prev.filter(d => d !== dayIndex) : [...prev, dayIndex]);
  };

  const captionOptions: { value: CaptionStyle; label: string; desc: string }[] = [
    { value: "bold", label: "Bold", desc: "Large white text, thick outline" },
    { value: "boxed", label: "Boxed", desc: "Text with colored background" },
    { value: "minimal", label: "Minimal", desc: "Clean small text" },
    { value: "none", label: "None", desc: "No captions" },
  ];

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-black text-gray-900 dark:text-gray-100 flex font-sans transition-colors duration-300">
      
      {/* ── Sidebar Navigation ── */}
      <aside className={`fixed lg:relative inset-y-0 left-0 z-40 w-64 bg-white dark:bg-zinc-950 border-r border-gray-200 dark:border-gray-800 transform transition-transform duration-300 ease-in-out ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="h-full flex flex-col">
          <div className="h-20 flex items-center px-6 border-b border-gray-200 dark:border-gray-800">
            <Sparkles className="w-6 h-6 text-yellow-500 mr-2" />
            <span className="font-extrabold text-xl tracking-tight">Viral<span className="text-yellow-500">Hooks</span></span>
          </div>
          
          <nav className="flex-1 px-4 py-6 space-y-1">
            <p className="px-4 text-[10px] font-bold uppercase text-gray-400 tracking-widest mb-2">Manual</p>
            {[
              { id: "dashboard", icon: LayoutDashboard, label: "Dashboard" },
              { id: "create", icon: Wand2, label: "Create Shorts" },
            ].map((item) => (
              <button key={item.id} onClick={() => setActiveTab(item.id as Tab)}
                className={`w-full flex items-center px-4 py-3 rounded-xl font-bold text-sm transition-all ${
                  activeTab === item.id ? "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400" : "text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-900"
                }`}>
                <item.icon className="w-5 h-5 mr-3" />{item.label}
              </button>
            ))}

            <p className="px-4 text-[10px] font-bold uppercase text-gray-400 tracking-widest mt-6 mb-2">Automation</p>
            {[
              { id: "queue", icon: ListVideo, label: "Server Queue" },
              { id: "library", icon: Library, label: "Clip Library" },
              { id: "settings", icon: SettingsIcon, label: "Bot Settings" },
            ].map((item) => (
              <button key={item.id} onClick={() => setActiveTab(item.id as Tab)}
                className={`w-full flex items-center px-4 py-3 rounded-xl font-bold text-sm transition-all ${
                  activeTab === item.id ? "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400" : "text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-900"
                }`}>
                <item.icon className="w-5 h-5 mr-3" />{item.label}
              </button>
            ))}
          </nav>
        </div>
      </aside>

      {/* ── Main Content Area ── */}
      <main className="flex-1 flex flex-col min-h-screen overflow-y-auto">
        <div className="p-6 md:p-10 relative">
          <AnimatePresence mode="wait">
            
            {/* ═══════════════════ DASHBOARD ═══════════════════ */}
            {activeTab === "dashboard" && (
              <motion.div key="dashboard" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="max-w-6xl mx-auto space-y-8">
                <div className="space-y-2">
                  <h1 className="text-3xl font-extrabold">Welcome to <span className="text-yellow-500">ViralHooks</span></h1>
                  <p className="text-gray-500 dark:text-gray-400">Create shorts manually or let the bot automate everything for you.</p>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {/* Quick Action: Create */}
                  <button onClick={() => setActiveTab("create")} className="bg-gradient-to-br from-yellow-500/10 to-yellow-600/5 dark:from-yellow-500/10 dark:to-yellow-900/10 rounded-3xl p-6 border border-yellow-500/30 shadow-sm flex flex-col justify-between h-44 text-left hover:border-yellow-500/60 transition-all group">
                    <Wand2 className="w-8 h-8 text-yellow-500 group-hover:scale-110 transition-transform" />
                    <div>
                      <p className="font-extrabold text-lg">Create Shorts</p>
                      <p className="text-gray-500 text-sm">Upload a video, pick your style, and download clips instantly.</p>
                    </div>
                  </button>
                  {/* Stats: Pending */}
                  <div className="bg-white dark:bg-zinc-900 rounded-3xl p-6 border border-gray-200 dark:border-gray-800 shadow-sm flex flex-col justify-between h-44">
                    <ListVideo className="w-8 h-8 text-blue-500" />
                    <div>
                      <p className="text-gray-500 font-bold text-sm">Pending in Bot Queue</p>
                      <p className="text-3xl font-extrabold">{queue.filter(q => q.status === "pending").length}</p>
                    </div>
                  </div>
                  {/* Stats: Completed */}
                  <div className="bg-white dark:bg-zinc-900 rounded-3xl p-6 border border-gray-200 dark:border-gray-800 shadow-sm flex flex-col justify-between h-44">
                    <Check className="w-8 h-8 text-green-500" />
                    <div>
                      <p className="text-gray-500 font-bold text-sm">Completed / Published</p>
                      <p className="text-3xl font-extrabold">{queue.filter(q => q.status === "done").length}</p>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ═══════════════════ CREATE SHORTS ═══════════════════ */}
            {activeTab === "create" && (
              <motion.div key="create" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="max-w-3xl mx-auto space-y-8">
                
                {generatedClips.length === 0 ? (
                  <>
                    <div className="space-y-2 text-center">
                      <h1 className="text-3xl font-extrabold">Create <span className="text-yellow-500">Viral Shorts</span></h1>
                      <p className="text-gray-500 dark:text-gray-400">Upload your long-form video and extract the most engaging moments into professionally framed 9:16 vertical clips.</p>
                    </div>

                    {/* Mode Toggle */}
                    <div className="flex justify-center">
                      <div className="bg-white dark:bg-zinc-900 p-1 rounded-full inline-flex relative border border-gray-200 dark:border-gray-800">
                        <button onClick={() => setCreateMode("engine")}
                          className={`relative z-10 flex items-center space-x-2 px-6 py-2.5 rounded-full font-bold text-sm transition-colors ${
                            createMode === "engine" ? "text-black dark:text-white" : "text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                          }`}>
                          <Cpu className="w-4 h-4" /><span>Heuristic Engine</span>
                        </button>
                        <button onClick={() => setCreateMode("ai")}
                          className={`relative z-10 flex items-center space-x-2 px-6 py-2.5 rounded-full font-bold text-sm transition-colors ${
                            createMode === "ai" ? "text-black dark:text-white" : "text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                          }`}>
                          <BrainCircuit className="w-4 h-4" /><span>AI Analysis</span>
                        </button>
                        <motion.div className="absolute top-1 bottom-1 w-1/2 bg-yellow-500/15 dark:bg-yellow-500/10 rounded-full z-0 border border-yellow-500/30" initial={false}
                          animate={{ left: createMode === "engine" ? "4px" : "calc(50% - 4px)" }}
                          transition={{ type: "spring", stiffness: 400, damping: 30 }} />
                      </div>
                    </div>

                    {/* Options Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* Caption Style */}
                      <div className="bg-white dark:bg-zinc-900 rounded-2xl p-5 space-y-3 border border-gray-200 dark:border-gray-800">
                        <div className="flex items-center space-x-2 text-sm font-bold text-gray-500"><Type className="w-4 h-4 text-yellow-500" /><span>Caption Style</span></div>
                        <div className="grid grid-cols-2 gap-2">
                          {captionOptions.map((opt) => (
                            <button key={opt.value} onClick={() => setCreateCaptionStyle(opt.value)}
                              className={`p-3 rounded-xl text-left transition-all border ${
                                createCaptionStyle === opt.value
                                  ? "border-yellow-500/50 bg-yellow-500/10 text-black dark:text-white"
                                  : "border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-black text-gray-500 hover:border-gray-300 dark:hover:border-gray-700"
                              }`}>
                              <p className="font-bold text-sm">{opt.label}</p>
                              <p className="text-xs mt-0.5 opacity-60">{opt.desc}</p>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Enhancement + Options */}
                      <div className="bg-white dark:bg-zinc-900 rounded-2xl p-5 space-y-3 border border-gray-200 dark:border-gray-800">
                        <div className="flex items-center space-x-2 text-sm font-bold text-gray-500"><Sparkles className="w-4 h-4 text-yellow-500" /><span>Video Options</span></div>
                        <button onClick={() => setCreateEnhance(!createEnhance)}
                          className={`w-full p-3 rounded-xl text-sm font-bold transition-all border ${
                            createEnhance ? "border-yellow-500/50 bg-yellow-500/10 text-yellow-600" : "border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-black text-gray-500"
                          }`}>
                          {createEnhance ? "Enhancement ON ✨" : "Enhancement OFF"}
                        </button>
                        <button onClick={() => setCreateAutoZoom(!createAutoZoom)}
                          className={`w-full p-3 rounded-xl text-sm font-bold transition-all border ${
                            createAutoZoom ? "border-yellow-500/50 bg-yellow-500/10 text-yellow-600" : "border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-black text-gray-500"
                          }`}>
                          {createAutoZoom ? "Auto-Zoom ON 🔍" : "Auto-Zoom OFF"}
                        </button>
                        <select value={createQuality} onChange={(e) => setCreateQuality(e.target.value)}
                          className="w-full bg-gray-50 dark:bg-black border border-gray-200 dark:border-gray-800 rounded-xl p-3 text-sm font-bold">
                          <option value="standard">Standard Quality</option>
                          <option value="high">High Quality</option>
                        </select>
                      </div>
                    </div>

                    {/* Upload Area */}
                    <div onDragOver={(e) => e.preventDefault()} onDrop={handleCreateDrop}
                      className={`relative rounded-3xl p-12 flex flex-col items-center justify-center text-center border-2 border-dashed transition-colors bg-white dark:bg-zinc-900 ${
                        createFile ? "border-yellow-500/50 bg-yellow-500/5" : "border-gray-300 dark:border-gray-700 hover:border-gray-400 dark:hover:border-gray-600"
                      }`}>
                      <input type="file" accept="video/*" onChange={handleCreateFileChange} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" disabled={isProcessing} />

                      {isProcessing ? (
                        <div className="flex flex-col items-center space-y-4 text-yellow-500">
                          <Loader2 className="w-12 h-12 animate-spin" />
                          <p className="text-lg font-bold">{processProgress}</p>
                          <p className="text-sm text-gray-500">This may take a few minutes for longer videos.</p>
                        </div>
                      ) : createFile ? (
                        <div className="flex flex-col items-center space-y-4">
                          <Video className="w-12 h-12 text-yellow-500" />
                          <div>
                            <p className="text-lg font-bold">{createFile.name}</p>
                            <p className="text-sm text-gray-500">{(createFile.size / (1024 * 1024)).toFixed(2)} MB</p>
                          </div>
                          <button onClick={(e) => { e.stopPropagation(); processVideo(); }}
                            className="mt-4 px-8 py-3 bg-yellow-500 text-black font-extrabold rounded-full hover:bg-yellow-400 transition-all z-10 relative shadow-lg shadow-yellow-500/20">
                            Generate Viral Clips
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center space-y-4 text-gray-400 pointer-events-none">
                          <UploadCloud className="w-12 h-12" />
                          <p className="text-lg font-bold">Drag & drop your video here</p>
                          <p className="text-sm">or click to browse from your computer</p>
                        </div>
                      )}
                    </div>
                    {createError && (
                      <p className="text-red-500 bg-red-500/10 border border-red-500/20 p-4 rounded-xl text-center">{createError}</p>
                    )}
                  </>
                ) : (
                  /* ── Generated Clips Results ── */
                  <div className="space-y-8">
                    <div className="flex items-center justify-between">
                      <h2 className="text-3xl font-extrabold flex items-center space-x-3">
                        {createMode === "engine" ? <Cpu className="text-yellow-500" /> : <BrainCircuit className="text-yellow-500" />}
                        <span>Generated Clips</span>
                      </h2>
                      <button onClick={() => { setGeneratedClips([]); setCreateFile(null); }}
                        className="text-gray-400 hover:text-white transition-colors font-bold text-sm">
                        ← Create Another
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                      {generatedClips.map((clip, idx) => (
                        <motion.div key={idx} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: idx * 0.1 }}
                          className="bg-white dark:bg-zinc-900 rounded-2xl overflow-hidden flex flex-col group border border-gray-200 dark:border-gray-800">
                          <div className="relative aspect-[9/16] bg-black border-b border-gray-200 dark:border-gray-800">
                            <video src={clip.url} controls className="w-full h-full object-contain" />
                          </div>
                          <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                            <div>
                              <h3 className="font-bold text-lg flex items-center justify-between">
                                Clip #{idx + 1}
                                <span className="text-xs bg-yellow-500/20 text-yellow-600 px-2 py-1 rounded-full font-extrabold">
                                  {createMode === "engine" ? "Engine" : "AI"}
                                </span>
                              </h3>
                              <p className="text-gray-500 text-sm mt-2">{clip.reason}</p>
                            </div>
                            <a href={clip.url} download={`viral-clip-${idx + 1}.mp4`}
                              className="flex items-center justify-center space-x-2 w-full px-4 py-2 bg-yellow-500 hover:bg-yellow-400 text-black rounded-lg transition-colors font-bold">
                              <Download className="w-4 h-4" /><span>Download</span>
                            </a>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                )}
              </motion.div>
            )}

            {/* ═══════════════════ SERVER QUEUE ═══════════════════ */}
            {activeTab === "queue" && (
              <motion.div key="queue" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="max-w-6xl mx-auto space-y-8">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h1 className="text-3xl font-extrabold">Server Queue</h1>
                    <p className="text-gray-500 dark:text-gray-400">Upload raw videos here. The cron worker will pull from here on schedule.</p>
                  </div>
                  <label className="cursor-pointer px-6 py-3 bg-yellow-500 text-black rounded-full font-bold text-sm hover:bg-yellow-400 transition-colors flex items-center gap-2 shadow-sm">
                    {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    {isUploading ? "Uploading..." : "Upload Videos"}
                    <input type="file" multiple accept="video/*" onChange={handleQueueFileChange} className="hidden" disabled={isUploading} />
                  </label>
                </div>

                <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
                  <div className="divide-y divide-gray-100 dark:divide-gray-800">
                    {queue.length === 0 ? <p className="p-8 text-center text-gray-500">Queue is empty. Upload videos to get started.</p> : queue.map((item) => (
                      <div key={item.id} className="grid grid-cols-12 gap-4 p-4 items-center hover:bg-gray-50 dark:hover:bg-black/10 transition-colors">
                        <div className="col-span-8 md:col-span-6 flex flex-col">
                          <span className="font-bold text-sm truncate">{item.originalName}</span>
                          {item.addedAt && <span className="text-xs text-gray-500">Added: {new Date(item.addedAt).toLocaleString()}</span>}
                        </div>
                        <div className="col-span-4 md:col-span-6">
                          <div className="flex items-center gap-2 mb-1">
                            {item.status === 'pending' && <span className="w-2 h-2 rounded-full bg-gray-300"></span>}
                            {item.status === 'processing' && <span className="w-2 h-2 rounded-full bg-yellow-500 animate-pulse"></span>}
                            {item.status === 'done' && <span className="w-2 h-2 rounded-full bg-green-500"></span>}
                            {item.status === 'failed' && <span className="w-2 h-2 rounded-full bg-red-500"></span>}
                            <span className="text-xs font-bold capitalize">{item.status}</span>
                          </div>
                          <div className="w-full bg-gray-200 dark:bg-gray-800 rounded-full h-1.5 overflow-hidden">
                            <div className={`h-full ${item.status === 'done' ? 'bg-green-500' : item.status === 'failed' ? 'bg-red-500' : 'bg-yellow-500'} transition-all duration-300`} style={{ width: `${item.progress}%` }} />
                          </div>
                          <span className="text-[10px] text-gray-500">{item.message}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {/* ═══════════════════ CLIP LIBRARY ═══════════════════ */}
            {activeTab === "library" && (
              <motion.div key="library" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="max-w-6xl mx-auto space-y-8">
                <div className="space-y-2">
                  <h1 className="text-3xl font-extrabold">Clip Library</h1>
                  <p className="text-gray-500 dark:text-gray-400">Your final generated content from the automation bot.</p>
                </div>
                <p className="text-gray-500 italic">Clips processed by the bot are saved to: <code className="bg-gray-100 dark:bg-zinc-800 px-2 py-1 rounded text-xs">data/outputs/</code></p>
              </motion.div>
            )}

            {/* ═══════════════════ SETTINGS ═══════════════════ */}
            {activeTab === "settings" && (
              <motion.div key="settings" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="max-w-4xl mx-auto space-y-8">
                <div className="flex justify-between items-end">
                  <div className="space-y-2">
                    <h1 className="text-3xl font-extrabold">Bot Configuration</h1>
                    <p className="text-gray-500 dark:text-gray-400">Configure schedules, API integrations, and video FX for the automation bot.</p>
                  </div>
                  <button onClick={saveSettings} className="px-6 py-3 bg-yellow-500 text-black rounded-full font-extrabold text-sm hover:bg-yellow-400 transition-colors shadow-lg">Save Settings</button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {/* Cron Scheduler */}
                  <div className="bg-white dark:bg-zinc-900 p-6 rounded-3xl border border-gray-200 dark:border-gray-800 shadow-sm space-y-4 md:col-span-2">
                    <h3 className="font-bold text-lg flex items-center gap-2"><Cpu className="w-5 h-5 text-yellow-500" /> Cron Schedule</h3>
                    <div className="space-y-4">
                      <div>
                        <label className="text-xs font-bold text-gray-500 uppercase block mb-2">Days of the Week</label>
                        <div className="flex gap-2">
                          {DAYS.map((day, idx) => (
                            <button key={day} onClick={() => toggleDay(idx)}
                              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors border ${scheduleDays.includes(idx) ? 'bg-yellow-500/10 border-yellow-500 text-yellow-600' : 'bg-gray-50 dark:bg-zinc-900 border-gray-200 dark:border-gray-800 text-gray-500'}`}>
                              {day}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="text-xs font-bold text-gray-500 uppercase block mb-1">Execution Time (24H)</label>
                        <input type="time" value={scheduleTime} onChange={(e) => setScheduleTime(e.target.value)} className="bg-gray-50 dark:bg-black border border-gray-200 dark:border-gray-800 rounded-lg p-2.5 text-sm font-medium focus:outline-none focus:border-yellow-500" />
                      </div>
                    </div>
                  </div>

                  {/* Social Publishing */}
                  <div className="bg-white dark:bg-zinc-900 p-6 rounded-3xl border border-gray-200 dark:border-gray-800 shadow-sm space-y-4 md:col-span-2">
                    <h3 className="font-bold text-lg flex items-center gap-2"><UploadCloud className="w-5 h-5 text-blue-500" /> Connected Social Accounts</h3>
                    <p className="text-sm text-gray-500">Authorize ViralHooks to post directly to your accounts using official APIs.</p>
                    <div className="space-y-4">
                      {/* YouTube */}
                      <div className="flex items-center justify-between p-4 bg-gray-50 dark:bg-black border border-gray-200 dark:border-gray-800 rounded-xl">
                        <div className="flex items-center gap-3">
                          <input type="checkbox" checked={postToYouTube} onChange={(e) => setPostToYouTube(e.target.checked)} className="w-5 h-5 accent-yellow-500" disabled={!isYoutubeConnected} />
                          <div>
                            <p className="font-bold">YouTube Shorts</p>
                            <p className="text-xs text-gray-500">{isYoutubeConnected ? "Connected" : "Not connected"}</p>
                          </div>
                        </div>
                        {isYoutubeConnected ? (
                          <button onClick={() => setIsYoutubeConnected(false)} className="px-4 py-2 text-xs font-bold text-red-500 bg-red-500/10 rounded-lg">Disconnect</button>
                        ) : (
                          <a href="/api/auth/youtube" className="px-4 py-2 text-xs font-bold bg-white dark:bg-zinc-800 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-100 dark:hover:bg-zinc-700 transition-colors">Connect YouTube</a>
                        )}
                      </div>

                      {/* TikTok */}
                      <div className="flex items-center justify-between p-4 bg-gray-50 dark:bg-black border border-gray-200 dark:border-gray-800 rounded-xl">
                        <div className="flex items-center gap-3">
                          <input type="checkbox" checked={postToTikTok} onChange={(e) => setPostToTikTok(e.target.checked)} className="w-5 h-5 accent-yellow-500" disabled={!isTiktokConnected} />
                          <div>
                            <p className="font-bold">TikTok</p>
                            <p className="text-xs text-gray-500">{isTiktokConnected ? "Connected" : "Not connected"}</p>
                          </div>
                        </div>
                        <button onClick={() => setIsTiktokConnected(!isTiktokConnected)} className={`px-4 py-2 text-xs font-bold rounded-lg ${isTiktokConnected ? 'text-red-500 bg-red-500/10' : 'bg-white dark:bg-zinc-800 border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-zinc-700'}`}>
                          {isTiktokConnected ? "Disconnect" : "Connect TikTok"}
                        </button>
                      </div>

                      {/* Instagram */}
                      <div className="flex items-center justify-between p-4 bg-gray-50 dark:bg-black border border-gray-200 dark:border-gray-800 rounded-xl">
                        <div className="flex items-center gap-3">
                          <input type="checkbox" checked={postToInstagram} onChange={(e) => setPostToInstagram(e.target.checked)} className="w-5 h-5 accent-yellow-500" disabled={!isInstagramConnected} />
                          <div>
                            <p className="font-bold">Instagram Reels</p>
                            <p className="text-xs text-gray-500">{isInstagramConnected ? "Connected" : "Not connected"}</p>
                          </div>
                        </div>
                        <button onClick={() => setIsInstagramConnected(!isInstagramConnected)} className={`px-4 py-2 text-xs font-bold rounded-lg ${isInstagramConnected ? 'text-red-500 bg-red-500/10' : 'bg-white dark:bg-zinc-800 border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-zinc-700'}`}>
                          {isInstagramConnected ? "Disconnect" : "Connect Instagram"}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Advanced Settings */}
                  <div className="bg-white dark:bg-zinc-900 p-6 rounded-3xl border border-gray-200 dark:border-gray-800 shadow-sm space-y-4 md:col-span-2">
                    <h3 className="font-bold text-lg flex items-center gap-2"><Sparkles className="w-5 h-5 text-purple-500" /> Video Pipeline Configurations</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs font-bold text-gray-500 uppercase block mb-1">Watermark Text</label>
                        <input type="text" value={watermark} onChange={(e) => setWatermark(e.target.value)} className="w-full bg-gray-50 dark:bg-black border border-gray-200 dark:border-gray-800 rounded-lg p-2.5 text-sm" />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-gray-500 uppercase block mb-1">Export Quality</label>
                        <select value={quality} onChange={(e) => setQuality(e.target.value)} className="w-full bg-gray-50 dark:bg-black border border-gray-200 dark:border-gray-800 rounded-lg p-2.5 text-sm">
                          <option value="standard">Standard (Fast Processing)</option>
                          <option value="high">High (Maximum Quality)</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Global Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div initial={{ opacity: 0, y: 50, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.9 }}
            className={`fixed bottom-8 right-8 px-6 py-4 rounded-2xl shadow-2xl font-bold text-sm flex items-center space-x-3 z-50 ${
              toast.type === "error" ? "bg-red-500 text-white" : toast.type === "success" ? "bg-green-500 text-white" : "bg-zinc-800 text-white"
            }`}>
            <span>{toast.message}</span>
            <button onClick={() => setToast(null)} className="p-1 hover:bg-white/20 rounded-full transition-colors"><X className="w-4 h-4" /></button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
