import React, { useState, useEffect, useRef } from 'react';
import { auth } from './firebase';
import MeetingChatbot from './MeetingChatbot';

const MeetingDetails = ({ meetingData, onBack, onNewMeeting }) => {
  const { meeting_id, overall_meeting_details, transcript_details, files_saved, isLoading } = meetingData;

  const [heading, setHeading] = useState(overall_meeting_details?.meeting_heading || (isLoading ? "Synthesizing Meeting..." : "Meeting details"));
  const [location, setLocation] = useState(overall_meeting_details?.location || (isLoading ? "Extracting..." : "Unknown Location"));
  const [date, setDate] = useState(overall_meeting_details?.meeting_date || (isLoading ? "Extracting..." : "Unknown Date"));
  const [transcriptNames, setTranscriptNames] = useState(files_saved || []);

  const [isEditingHeading, setIsEditingHeading] = useState(false);
  const [isEditingLocation, setIsEditingLocation] = useState(false);
  const [isEditingDate, setIsEditingDate] = useState(false);
  const [editingTranscriptIndex, setEditingTranscriptIndex] = useState(null);

  const [viewingTranscript, setViewingTranscript] = useState(null);
  const [transcriptContent, setTranscriptContent] = useState("");
  const [isFetchingTranscript, setIsFetchingTranscript] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");
  const [activeSubTab, setActiveSubTab] = useState("actions");
  const [showExportDropdown, setShowExportDropdown] = useState(false);
  const [isAnalyzingSentiment, setIsAnalyzingSentiment] = useState(false);
  const [sentimentData, setSentimentData] = useState(meetingData.sentiment_analysis || null);
  const [activeSentimentTab, setActiveSentimentTab] = useState("overall");
  const [activeDialogueIndex, setActiveDialogueIndex] = useState(0);
  const [isDialoguePlaying, setIsDialoguePlaying] = useState(false);
  const dialogueIntervalRef = useRef(null);
  const mainCanvasRef = useRef(null);

  // Scroll to top on tab change
  useEffect(() => {
    if (mainCanvasRef.current) {
      mainCanvasRef.current.scrollTo(0, 0);
    }
  }, [activeTab]);

  const handleExport = async (format) => {
    try {
      const userToken = await auth.currentUser?.getIdToken();
      if (!userToken) return;

      const response = await fetch(`http://localhost:8000/api/meeting/${meeting_id}/export?format=${format}`, {
        headers: {
          'Authorization': `Bearer ${userToken}`,
        },
      });

      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const safeHeading = heading.replace(/[^a-z0-9]/gi, '_');
        a.download = `${safeHeading}_Intelligence.${format}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
      } else {
        alert('Could not generate export. Please try again.');
      }
    } catch (err) {
      console.error('Export failed:', err);
      alert('Connection error. Check your backend server.');
    } finally {
      setShowExportDropdown(false);
    }
  };

  // Deadline logic
  const getDeadlineBadge = (deadline) => {
    if (!deadline) return "bg-slate-50 text-slate-500 border border-slate-200/50";

    const now = new Date();
    now.setHours(0, 0, 0, 0);

    let dDate = new Date(deadline);

    const deadlineLower = deadline.toLowerCase();
    if (isNaN(dDate.getTime())) {
      if (deadlineLower.includes('today')) dDate = new Date();
      else if (deadlineLower.includes('tomorrow')) {
        dDate = new Date();
        dDate.setDate(dDate.getDate() + 1);
      } else if (deadlineLower.includes('asap')) return "bg-red-50 text-red-600 border border-red-200/60";
      else return "bg-blue-50 text-blue-600 border border-blue-200/60";
    }

    dDate.setHours(0, 0, 0, 0);
    const diffTime = dDate - now;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays < 0) return "bg-red-600 text-white shadow-sm";
    if (diffDays === 0) return "bg-red-50 text-red-700 border border-red-200";
    if (diffDays <= 2) return "bg-amber-50 text-amber-700 border border-amber-200";
    if (diffDays <= 7) return "bg-blue-50 text-blue-700 border border-blue-200";
    return "bg-emerald-50 text-emerald-700 border border-emerald-200";
  };

  const getDeadlineText = (deadline) => {
    if (!deadline) return "No date";

    const now = new Date();
    now.setHours(0, 0, 0, 0);

    let dDate = new Date(deadline);

    const deadlineLower = deadline.toLowerCase();
    if (isNaN(dDate.getTime())) {
      if (deadlineLower.includes('today')) dDate = new Date();
      else if (deadlineLower.includes('tomorrow')) {
        dDate = new Date();
        dDate.setDate(dDate.getDate() + 1);
      } else {
        return deadline;
      }
    }

    dDate.setHours(0, 0, 0, 0);
    const day = String(dDate.getDate()).padStart(2, '0');
    const month = String(dDate.getMonth() + 1).padStart(2, '0');
    const year = dDate.getFullYear();

    return `${day}/${month}/${year}`;
  };

  useEffect(() => {
    if (!isLoading && overall_meeting_details) {
      setHeading(overall_meeting_details.meeting_heading || "Meeting details");
      setLocation(overall_meeting_details.location || "Unknown Location");
      setDate(overall_meeting_details.meeting_date || "Unknown Date");
      if (files_saved) setTranscriptNames(files_saved);
      if (meetingData.sentiment_analysis) setSentimentData(meetingData.sentiment_analysis);
    }
  }, [isLoading, overall_meeting_details, files_saved]);

  const fetchTranscript = async (fileName) => {
    if (!meeting_id) {
      alert("Meeting ID is missing.");
      return;
    }
    setViewingTranscript(fileName);
    setIsFetchingTranscript(true);
    setTranscriptContent("");
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch(`http://localhost:8000/api/meeting/${meeting_id}/transcript/${fileName}`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (res.ok) {
        const data = await res.json();
        setTranscriptContent(data.content);
      } else {
        setTranscriptContent("Failed to load transcript.");
      }
    } catch (err) {
      console.error(err);
      setTranscriptContent("Error connecting to server.");
    } finally {
      setIsFetchingTranscript(false);
    }
  };

  const updateMeetingInfo = async (updates) => {
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch(`http://localhost:8000/api/meeting/${meeting_id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(updates)
      });
      if (!res.ok) {
        console.error("Failed to update meeting info");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const summary = overall_meeting_details?.overall_executive_summary || "No overall summary available.";

  const handleRunSentimentAnalysis = async (force = false) => {
    setIsAnalyzingSentiment(true);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch(`http://localhost:8000/api/meeting/${meeting_id}/sentiment${force ? '?force=true' : ''}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (res.ok) {
        const data = await res.json();
        setSentimentData(data);
      } else {
        alert("Failed to analyze sentiment. Please try again.");
      }
    } catch (err) {
      console.error(err);
      alert("Connection error.");
    } finally {
      setIsAnalyzingSentiment(false);
    }
  };

  const SpeakerStat = ({ label, value, color }) => (
    <div className="space-y-1.5">
      <div className="flex justify-between items-center text-[9px] font-bold uppercase tracking-widest text-slate-400">
        <span>{label}</span>
        <span className="text-slate-600">{value}%</span>
      </div>
      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
        <div 
          className={`h-full ${color} rounded-full transition-all duration-1000 ease-out`} 
          style={{ width: `${value}%` }}
        />
      </div>
    </div>
  );

  const SENTIMENT_CONFIG = {
    Consensus: { color: "bg-emerald-100 text-emerald-700 border-emerald-200", icon: "check_circle", gradient: "#10b981" },
    Excitement: { color: "bg-rose-100 text-rose-700 border-rose-200", icon: "celebration", gradient: "#f43f5e" },
    Conflict: { color: "bg-orange-100 text-orange-700 border-orange-200", icon: "flash_on", gradient: "#f97316" },
    Frustration: { color: "bg-red-100 text-red-700 border-red-200", icon: "sentiment_dissatisfied", gradient: "#ef4444" },
    Hesitation: { color: "bg-amber-100 text-amber-700 border-amber-200", icon: "help_outline", gradient: "#f59e0b" },
    Informational: { color: "bg-blue-100 text-blue-700 border-blue-200", icon: "info", gradient: "#3b82f6" },
    Directing: { color: "bg-indigo-100 text-indigo-700 border-indigo-200", icon: "arrow_forward", gradient: "#6366f1" },
  };

  const getActiveSentimentColor = (score) => {
    if (score >= 50) return "#10b981";
    if (score >= 20) return "#34d399";
    if (score >= 0) return "#6ee7b7";
    if (score >= -20) return "#fbbf24";
    if (score >= -50) return "#f97316";
    return "#ef4444";
  };

  // Spider chart component using pure SVG
  const SpiderChart = ({ speakers }) => {
    if (!speakers || speakers.length === 0) return null;
    const axes = ['alignment', 'pushback', 'enthusiasm', 'frustration', 'action_focus'];
    const axisLabels = ['Alignment', 'Pushback', 'Enthusiasm', 'Frustration', 'Action Focus'];
    const speakerColors = ['#003265', '#f43f5e', '#10b981', '#f59e0b', '#6366f1', '#06b6d4', '#8b5cf6'];
    const cx = 150, cy = 150, maxR = 110;

    const angleSlice = (2 * Math.PI) / axes.length;

    const getPoint = (axisIndex, value) => {
      const angle = angleSlice * axisIndex - Math.PI / 2;
      const r = (value / 100) * maxR;
      return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
    };

    const gridLevels = [20, 40, 60, 80, 100];

    return (
      <svg viewBox="0 0 300 300" className="w-full max-w-[320px] mx-auto">
        {/* Background grid */}
        {gridLevels.map((level) => (
          <polygon
            key={level}
            points={axes.map((_, i) => {
              const p = getPoint(i, level);
              return `${p.x},${p.y}`;
            }).join(' ')}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="0.5"
          />
        ))}
        {/* Axis lines */}
        {axes.map((_, i) => {
          const p = getPoint(i, 100);
          return <line key={i} x1={cx} y1={cy} x2={p.x} y2={p.y} stroke="#e2e8f0" strokeWidth="0.5" />;
        })}
        {/* Axis labels */}
        {axisLabels.map((label, i) => {
          const p = getPoint(i, 125);
          return (
            <text key={i} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="middle" fontSize="8" fontWeight="700" fill="#94a3b8" letterSpacing="0.05em">
              {label.toUpperCase()}
            </text>
          );
        })}
        {/* Speaker polygons */}
        {speakers.map((speaker, si) => {
          const points = axes.map((axis, i) => {
            const p = getPoint(i, speaker[axis] || 0);
            return `${p.x},${p.y}`;
          }).join(' ');
          return (
            <g key={si}>
              <polygon
                points={points}
                fill={speakerColors[si % speakerColors.length]}
                fillOpacity="0.12"
                stroke={speakerColors[si % speakerColors.length]}
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              {axes.map((axis, i) => {
                const p = getPoint(i, speaker[axis] || 0);
                return <circle key={i} cx={p.x} cy={p.y} r="3" fill={speakerColors[si % speakerColors.length]} />;
              })}
            </g>
          );
        })}
      </svg>
    );
  };

  // Dialogue playback
  const startDialoguePlayback = (dialogues) => {
    if (dialogueIntervalRef.current) clearInterval(dialogueIntervalRef.current);
    setIsDialoguePlaying(true);
    dialogueIntervalRef.current = setInterval(() => {
      setActiveDialogueIndex(prev => {
        if (prev >= dialogues.length - 1) {
          clearInterval(dialogueIntervalRef.current);
          setIsDialoguePlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 2500);
  };

  const stopDialoguePlayback = () => {
    if (dialogueIntervalRef.current) clearInterval(dialogueIntervalRef.current);
    setIsDialoguePlaying(false);
  };

  useEffect(() => {
    return () => {
      if (dialogueIntervalRef.current) clearInterval(dialogueIntervalRef.current);
    };
  }, []);

  // Reset dialogue index when switching sentiment tabs
  useEffect(() => {
    setActiveDialogueIndex(0);
    stopDialoguePlayback();
  }, [activeSentimentTab]);


  return (
    <div className="font-body text-on-surface bg-surface min-h-screen flex flex-col relative" style={{ backgroundImage: 'radial-gradient(#c2c6d2 0.3px, transparent 0.3px)', backgroundSize: '32px 32px' }}>
      {/* SideNavBar Execution */}
      <aside className="fixed left-0 top-0 h-full z-40 flex flex-col py-8 px-3 lg:px-6 bg-white dark:bg-slate-900 w-20 lg:w-64 border-r border-outline-variant/20 transition-all duration-300">
        <div className="mb-10 flex items-center gap-3 px-2">
          <div className="w-10 h-10 bg-transparent rounded-xl flex items-center justify-center overflow-hidden">
            <img src="/logo.png" alt="Crux HQ" className="w-full h-full object-contain" />
          </div>
          <div className="hidden lg:block">
            <h1 className="text-xl font-bold tracking-tight text-primary dark:text-blue-400 font-headline leading-tight">Crux HQ</h1>
            <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500 font-bold">Workspace</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1">
          <button
            onClick={() => setActiveTab("overview")}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl group transition-all ${activeTab === 'overview' ? 'sidebar-item-active text-primary bg-surface-container-low font-bold shadow-sm' : 'text-outline hover:text-primary hover:bg-surface-container-low font-medium'}`}
          >
            <span className="material-symbols-outlined" style={{ fontVariationSettings: activeTab === 'overview' ? "'FILL' 1" : "'FILL' 0" }}>dashboard</span>
            <span className="text-sm tracking-tight hidden lg:block">Overview</span>
          </button>

          <button
            onClick={() => setActiveTab("decisions")}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl group transition-all ${activeTab === 'decisions' ? 'sidebar-item-active text-primary bg-surface-container-low font-bold shadow-sm' : 'text-outline hover:text-primary hover:bg-surface-container-low font-medium'}`}
          >
            <span className="material-symbols-outlined" style={{ fontVariationSettings: activeTab === 'decisions' ? "'FILL' 1" : "'FILL' 0" }}>gavel</span>
            <span className="text-sm tracking-tight hidden lg:block">Decision/Action</span>
          </button>

          <button
            onClick={() => setActiveTab("chatbot")}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl group transition-all ${activeTab === 'chatbot' ? 'sidebar-item-active text-primary bg-surface-container-low font-bold shadow-sm' : 'text-outline hover:text-primary hover:bg-surface-container-low font-medium'}`}
          >
            <span className="material-symbols-outlined" style={{ fontVariationSettings: activeTab === 'chatbot' ? "'FILL' 1" : "'FILL' 0" }}>smart_toy</span>
            <span className="text-sm tracking-tight hidden lg:block">Chatbot</span>
          </button>

          <button
            onClick={() => setActiveTab("sentiment")}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl group transition-all ${activeTab === 'sentiment' ? 'sidebar-item-active text-primary bg-surface-container-low font-bold shadow-sm' : 'text-outline hover:text-primary hover:bg-surface-container-low font-medium'}`}
          >
            <span className="material-symbols-outlined" style={{ fontVariationSettings: activeTab === 'sentiment' ? "'FILL' 1" : "'FILL' 0" }}>bar_chart</span>
            <span className="text-sm tracking-tight hidden lg:block">Sentiment Analysis</span>
          </button>
        </nav>
        <div className="mt-auto pt-6 px-4">
          <button onClick={onNewMeeting} className="w-full flex items-center justify-center gap-2 bg-[#00488D] text-white py-3.5 rounded-xl font-bold text-sm hover:bg-[#003265] transition-colors shadow-md">
            <span className="material-symbols-outlined text-[20px]">add</span>
            New Meeting
          </button>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div ref={mainCanvasRef} className="flex-1 flex flex-col h-screen pl-20 lg:pl-64 w-full max-w-full box-border overflow-y-auto no-scrollbar">
        {/* TopNavBar Execution */}
        <header className="sticky top-0 w-full z-30 flex justify-between items-center px-4 lg:px-8 h-16 bg-white/80 backdrop-blur-md border-b border-outline-variant/10 font-headline text-sm shrink-0">
          <div className="flex items-center gap-3 lg:gap-6">
            <button onClick={onBack} className="flex items-center gap-2 text-outline hover:text-primary transition-colors group">
              <span className="material-symbols-outlined text-lg">arrow_back</span>
              <span className="font-medium hidden sm:block">Back to Meetings</span>
            </button>
            <div className="h-4 w-[1px] bg-outline-variant/30"></div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 max-w-[120px] sm:max-w-xs md:max-w-md truncate">
              <h2 className="text-xs sm:text-sm font-bold text-primary truncate">Workspace / {heading}</h2>
            </div>
          </div>
          <div className="flex items-center gap-1 sm:gap-3">
            <button className="hidden sm:block p-2 text-outline hover:bg-surface-container rounded-lg transition-colors">
              <span className="material-symbols-outlined">share</span>
            </button>
            <button className="hidden sm:block p-2 text-outline hover:bg-surface-container rounded-lg transition-colors">
              <span className="material-symbols-outlined">more_vert</span>
            </button>
            <button className="bg-primary text-white px-3 sm:px-5 py-2 rounded-lg text-[10px] sm:text-xs font-bold tracking-wide shadow-sm hover:shadow-md hover:bg-primary/90 transition-all sm:ml-2 whitespace-nowrap">
              Export
            </button>
          </div>
        </header>

        {/* Canvas Area */}
        <main className="p-4 sm:p-8 lg:px-12 flex flex-col pb-12 max-w-7xl mx-auto w-full flex-1 min-h-[calc(100vh-4rem)] break-words relative overflow-x-hidden">

          {/* Persistent Intelligence Header for ALL Hubs */}
          <div className={`animate-in fade-in duration-500 flex-shrink-0 mb-1`}>
            <div className="flex flex-col md:flex-row justify-between items-center gap-6 pb-2 border-b border-outline-variant/10">
              <div className="max-w-2xl">
                {activeTab === "overview" ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-primary font-bold text-[10px] uppercase tracking-[0.2em] opacity-60">
                      <span className="material-symbols-outlined text-xs">account_tree</span>
                      Intelligence Core
                    </div>
                    {isEditingHeading ? (
                      <input
                        type="text"
                        value={heading}
                        onChange={(e) => setHeading(e.target.value)}
                        onBlur={() => {
                          setIsEditingHeading(false);
                          updateMeetingInfo({ meeting_heading: heading });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            setIsEditingHeading(false);
                            updateMeetingInfo({ meeting_heading: heading });
                          }
                        }}
                        autoFocus
                        className="text-4xl md:text-5xl font-headline font-extrabold tracking-tight text-on-surface bg-transparent border-b-2 border-primary focus:outline-none w-full py-1"
                      />
                    ) : (
                      <div className="flex items-center justify-between sm:justify-start gap-3 group cursor-pointer w-full" onClick={() => setIsEditingHeading(true)}>
                        <h1 className="text-3xl sm:text-4xl md:text-5xl font-headline font-extrabold tracking-tight text-on-surface break-words max-w-[85%]">
                          {heading}
                        </h1>
                        <span className="material-symbols-outlined text-outline opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">edit</span>
                      </div>
                    )}
                    <div className="flex items-center gap-4 text-sm font-medium mt-1">
                      <div className="flex items-center gap-2 text-outline/60">
                        <span className="material-symbols-outlined text-base">location_on</span>
                        {isEditingLocation ? (
                          <input
                            type="text"
                            value={location}
                            onChange={(e) => setLocation(e.target.value)}
                            onBlur={() => {
                              setIsEditingLocation(false);
                              updateMeetingInfo({ location: location });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                setIsEditingLocation(false);
                                updateMeetingInfo({ location: location });
                              }
                            }}
                            autoFocus
                            className="text-sm font-medium bg-transparent border-b border-primary/50 focus:border-primary focus:outline-none py-0.5"
                          />
                        ) : (
                          <div className="flex items-center gap-2 group cursor-pointer" onClick={() => setIsEditingLocation(true)}>
                            <span>{location}</span>
                            <span className="material-symbols-outlined text-xs opacity-0 group-hover:opacity-100 transition-opacity">edit</span>
                          </div>
                        )}
                      </div>

                      <div className="h-3 w-[1px] bg-outline-variant/30"></div>

                      <div className="flex items-center gap-2 text-outline/60">
                        <span className="material-symbols-outlined text-base">calendar_today</span>
                        {isEditingDate ? (
                          <input
                            type="text"
                            value={date}
                            onChange={(e) => setDate(e.target.value)}
                            onBlur={() => {
                              setIsEditingDate(false);
                              updateMeetingInfo({ meeting_date: date });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                setIsEditingDate(false);
                                updateMeetingInfo({ meeting_date: date });
                              }
                            }}
                            autoFocus
                            className="text-sm font-medium bg-transparent border-b border-primary/50 focus:border-primary focus:outline-none py-0.5"
                          />
                        ) : (
                          <div className="flex items-center gap-2 group cursor-pointer" onClick={() => setIsEditingDate(true)}>
                            <span>{date}</span>
                            <span className="material-symbols-outlined text-xs opacity-0 group-hover:opacity-100 transition-opacity">edit</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <h1 className="text-5xl md:text-6xl font-headline font-normal tracking-tight text-on-surface transition-all duration-300">
                    {activeTab === "decisions" ? (
                      <><span className="font-extrabold">Decision</span> & <span className="italic font-playfair font-extrabold">Action</span> Item Hub</>
                    ) : activeTab === "sentiment" ? (
                      <><span className="font-extrabold">Sentiment</span> & <span className="italic font-playfair font-extrabold">Behavioral</span> Analysis</>
                    ) : (
                      <><span className="font-extrabold">Meeting</span> & <span className="italic font-playfair font-extrabold">Context</span> Oracle</>
                    )}
                  </h1>
                )}
              </div>
              <p className="max-w-xs text-[13px] text-slate-500 leading-relaxed font-body transition-opacity duration-300">
                {activeTab === "overview"
                  ? "All your meetings, neatly summarized and easy to find."
                  : activeTab === "decisions"
                    ? "Never miss a deadline. Track every decision and action item."
                    : activeTab === "sentiment"
                      ? "Get a quick read on the mood and tone of the conversation"
                      : "Chat directly with your transcripts to find specific answers fast."
                }
              </p>
            </div>
          </div>

          <div className="flex-1 flex flex-col min-h-0 relative">
            {activeTab === "overview" && (
              <div className="pb-12 h-full">
                <section>
                  {isLoading ? (
                    <div className="animate-pulse space-y-3 max-w-full">
                      <div className="h-4 bg-outline-variant/20 rounded w-full"></div>
                      <div className="h-4 bg-outline-variant/20 rounded w-5/6"></div>
                      <div className="h-4 bg-outline-variant/20 rounded w-4/6"></div>
                    </div>
                  ) : (
                    <p className="text-on-surface-variant max-w-full leading-relaxed text-sm mb-8">
                      {summary}
                    </p>
                  )}
                </section>

                <div className="grid grid-cols-12 gap-8">
                  <div className="col-span-12 space-y-6">
                    {(files_saved || []).map((fileName, index) => {
                      const detail = transcript_details ? transcript_details[index] : null;
                      const isItemLoading = isLoading || !detail;

                      return (
                        <article key={index} className="bg-white rounded-2xl border border-outline-variant/10 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-[0_8px_24px_rgba(0,0,0,0.06)] transition-all overflow-hidden">
                          <div className="p-6">
                            <div className="flex justify-between items-center mb-4">
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-lg bg-primary/5 flex items-center justify-center">
                                  <span className="material-symbols-outlined text-primary">description</span>
                                </div>
                                <div className="flex-1 min-w-0">
                                  {editingTranscriptIndex === index ? (
                                    <input
                                      type="text"
                                      value={transcriptNames[index]}
                                      onChange={(e) => {
                                        const newNames = [...transcriptNames];
                                        newNames[index] = e.target.value;
                                        setTranscriptNames(newNames);
                                      }}
                                      onBlur={() => setEditingTranscriptIndex(null)}
                                      onKeyDown={(e) => e.key === 'Enter' && setEditingTranscriptIndex(null)}
                                      autoFocus
                                      className="text-base font-bold text-on-surface bg-transparent border-b border-primary/50 focus:border-primary focus:outline-none w-full max-w-sm py-0.5"
                                    />
                                  ) : (
                                    <div className={`flex items-center gap-2 group ${!isLoading ? 'cursor-pointer' : ''}`} onClick={() => !isLoading && setEditingTranscriptIndex(index)}>
                                      <h3 className="text-base font-bold text-on-surface truncate">{transcriptNames[index]}</h3>
                                      {!isLoading && <span className="material-symbols-outlined text-sm text-outline opacity-0 group-hover:opacity-100 transition-opacity shrink-0">edit</span>}
                                    </div>
                                  )}
                                  <p className="text-[11px] text-outline font-bold uppercase tracking-[0.05em] mt-1.5 opacity-80">
                                    {isItemLoading ? <span className="animate-pulse bg-outline-variant/20 rounded h-3 w-20 inline-block"></span> : (detail.meeting_date || 'Unknown Date')}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-6">
                                <div className="text-right">
                                  <p className="text-[10px] text-outline uppercase font-bold tracking-widest leading-none mb-1">Duration</p>
                                  <p className="text-sm font-bold text-on-surface">
                                    {isItemLoading ? <span className="animate-pulse bg-outline-variant/20 rounded h-4 w-12 inline-block"></span> : (detail.duration || 'N/A')}
                                  </p>
                                </div>
                                <div className="text-right">
                                  <p className="text-[10px] text-outline uppercase font-bold tracking-widest leading-none mb-1">Participants</p>
                                  <p className="text-sm font-bold text-on-surface">
                                    {isItemLoading ? <span className="animate-pulse bg-outline-variant/20 rounded h-4 w-6 inline-block"></span> : (detail.participant_count || '0')}
                                  </p>
                                </div>
                              </div>
                            </div>
                            <div className="bg-surface-container-low rounded-xl p-4 border-l-2 border-primary mb-4 min-h-[5rem]">
                              {isItemLoading ? (
                                <div className="animate-pulse space-y-2 mt-1">
                                  <div className="h-3 bg-outline-variant/20 rounded w-full"></div>
                                  <div className="h-3 bg-outline-variant/20 rounded w-4/5"></div>
                                  <div className="h-3 bg-outline-variant/20 rounded w-5/6"></div>
                                </div>
                              ) : (
                                <p className="text-sm text-on-surface-variant leading-relaxed">
                                  <span className="font-bold text-primary mr-2">AI Summary:</span>
                                  {detail.executive_summary || (detail.error ? `Error: ${detail.error}` : 'No summary generated.')}
                                </p>
                              )}
                            </div>
                            <div className="flex justify-between items-center pt-2">
                              <div className="flex items-center gap-2">
                                <span className="material-symbols-outlined text-outline text-sm">format_align_left</span>
                                <span className="text-xs font-semibold text-outline">
                                  {isItemLoading ? <span className="animate-pulse bg-outline-variant/20 rounded h-3 w-12 inline-block"></span> : `${(detail.word_count || 0).toLocaleString()} words`}
                                </span>
                              </div>
                              <button onClick={() => fetchTranscript(fileName)} className="text-primary hover:bg-primary/5 px-4 py-2 rounded-lg text-sm font-bold transition-all border border-primary/10" disabled={isLoading}>
                                View Full Transcript
                              </button>
                            </div>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}

            {activeTab === "decisions" && (
              <div className="animate-in fade-in duration-500 h-full pb-12">
                {/* Main Intelligence Card */}
                <div className="bg-surface-container-lowest rounded-2xl p-8 shadow-[0_12px_40px_rgba(0,72,141,0.04)] border border-white/40">
                  {/* Header with Stats & Export */}
                  <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-10 pb-8 border-b border-surface-container gap-6">
                    <div className="space-y-1">
                      <h3 className="text-2xl font-headline font-bold text-primary">Meeting Extraction</h3>
                      <p className="text-sm text-slate-400 font-body uppercase tracking-[0.1em] font-semibold">Processed from {transcriptNames.length} Transcripts</p>
                    </div>
                    <div className="flex items-center gap-8">
                      <div className="text-right hidden md:block">
                        <p className="text-[10px] uppercase font-bold tracking-widest text-slate-400 mb-1">Total Items</p>
                        <p className="text-xl font-headline font-extrabold text-primary">
                          {(overall_meeting_details?.actions?.length || 0) + (overall_meeting_details?.decisions?.length || 0)}
                        </p>
                      </div>
                      <div className="relative">
                        <button
                          onClick={() => setShowExportDropdown(!showExportDropdown)}
                          className="flex items-center gap-3 bg-[#003265] text-white px-8 py-3 rounded-xl font-bold text-xs uppercase tracking-widest shadow-lg hover:shadow-primary-container/20 transition-all active:scale-95 m3-elevation-2"
                        >
                          <span className="material-symbols-outlined text-sm">download</span>
                          <span>Export</span>
                          <span className="material-symbols-outlined text-sm">expand_more</span>
                        </button>

                        {showExportDropdown && (
                          <div className="absolute right-0 mt-2 w-48 bg-white rounded-xl shadow-2xl border border-outline-variant/10 py-2 z-50 animate-in fade-in zoom-in-95 duration-200">
                            <button
                              onClick={() => handleExport('pdf')}
                              className="w-full text-left px-4 py-3 text-sm text-on-surface hover:bg-surface-container transition-colors flex items-center gap-3"
                            >
                              <span className="material-symbols-outlined text-error text-[20px]">picture_as_pdf</span>
                              <span className="font-medium">Export as PDF</span>
                            </button>
                            <button
                              onClick={() => handleExport('csv')}
                              className="w-full text-left px-4 py-3 text-sm text-on-surface hover:bg-surface-container transition-colors flex items-center gap-3"
                            >
                              <span className="material-symbols-outlined text-green-600 text-[20px]">table_view</span>
                              <span className="font-medium">Export as CSV</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Sub-Tab Navigation */}
                  <div className="flex gap-10 mb-10 overflow-x-auto no-scrollbar border-b border-surface-container">
                    <button
                      onClick={() => setActiveSubTab("actions")}
                      className={`pb-5 text-[11px] font-extrabold uppercase tracking-[0.2em] transition-all flex items-center gap-3 border-b-2 ${activeSubTab === "actions" ? "border-primary text-primary" : "border-transparent text-slate-400 hover:text-slate-600"
                        }`}
                    >
                      <span className="material-symbols-outlined text-lg" style={activeSubTab === "actions" ? { fontVariationSettings: "'FILL' 1" } : {}}>task_alt</span>
                      Action Items
                    </button>
                    <button
                      onClick={() => setActiveSubTab("decisions")}
                      className={`pb-5 text-[11px] font-extrabold uppercase tracking-[0.2em] transition-all flex items-center gap-3 border-b-2 ${activeSubTab === "decisions" ? "border-primary text-primary" : "border-transparent text-slate-400 hover:text-slate-600"
                        }`}
                    >
                      <span className="material-symbols-outlined text-lg" style={activeSubTab === "decisions" ? { fontVariationSettings: "'FILL' 1" } : {}}>gavel</span>
                      Key Decisions
                    </button>
                  </div>

                  {activeSubTab === "actions" ? (
                    <div className="overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse min-w-[720px]">
                          <thead>
                            <tr className="text-[10px] uppercase tracking-[0.25em] text-outline font-bold border-b border-surface-container">
                              <th className="pb-6 pl-2 w-[20%]">Assignee</th>
                              <th className="pb-6 w-[60%]">Task Description</th>
                              <th className="pb-6 pl-6 pr-4 w-[12%]">Status</th>
                              <th className="pb-6 pr-2 text-right w-[8%]">Deadline</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {overall_meeting_details?.actions?.length > 0 ? (
                              overall_meeting_details.actions.map((action, i) => (
                                <tr key={i} className="group hover:bg-surface-container-low transition-colors duration-300">
                                  <td className="py-8 pl-2">
                                    <div className="flex items-center gap-3 group-hover:translate-x-1 transition-transform">
                                      <div className="w-10 h-10 rounded-xl bg-primary/5 flex items-center justify-center text-xs font-extrabold text-primary border border-primary/10 shadow-sm">
                                        {action.assignee ? action.assignee.split(' ').map(n => n[0]).join('').toUpperCase() : '?'}
                                      </div>
                                      <span className="text-sm font-bold text-on-surface">{action.assignee || 'Unassigned'}</span>
                                    </div>
                                  </td>
                                  <td className="py-8">
                                    <p className="text-sm text-on-surface-variant leading-relaxed max-w-sm">
                                      {action.task}
                                    </p>
                                  </td>
                                  <td className="py-8 pl-6 pr-4">
                                    <div className="relative inline-block w-40">
                                      <select
                                        value={action.status || 'Pending'}
                                        onChange={() => { }}
                                        className="appearance-none w-full bg-surface-container-low border border-outline-variant/20 text-on-surface-variant text-[10px] font-bold uppercase tracking-widest rounded-xl px-4 py-3 pr-10 focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all cursor-pointer"
                                      >
                                        <option value="To Do">To Do</option>
                                        <option value="Pending">Pending</option>
                                        <option value="In progress">In Progress</option>
                                        <option value="In review">In Review</option>
                                        <option value="Completed">Completed</option>
                                      </select>
                                      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-slate-400">
                                        <span className="material-symbols-outlined text-sm">expand_more</span>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-8 pr-2 text-right">
                                    <span className={`px-4 py-2 rounded-full text-[10px] font-extrabold uppercase tracking-wider shadow-sm transition-colors whitespace-nowrap ${getDeadlineBadge(action.deadline)}`}>
                                      {getDeadlineText(action.deadline)}
                                    </span>
                                  </td>
                                </tr>
                              ))
                            ) : (
                              <tr>
                                <td colSpan="4" className="py-24 text-center">
                                  <div className="flex flex-col items-center gap-4 opacity-40">
                                    <span className="material-symbols-outlined text-5xl">inventory_2</span>
                                    <p className="text-sm font-bold tracking-widest uppercase">No Action Items Detected</p>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      {overall_meeting_details?.decisions?.length > 0 ? (
                        overall_meeting_details.decisions.map((decision, i) => (
                          <article key={i} className="group relative bg-surface-container-low/50 hover:bg-surface-container-low p-6 rounded-2xl border border-outline-variant/10 transition-all duration-500 hover:shadow-xl hover:shadow-primary-container/5 overflow-hidden">
                            <div className="absolute top-0 right-0 p-6 opacity-0 group-hover:opacity-100 transition-opacity">
                              <span className="material-symbols-outlined text-primary/20 text-6xl" style={{ fontVariationSettings: "'FILL' 1" }}>gavel</span>
                            </div>
                            <div className="relative z-10 space-y-4">
                              <div className="flex items-center gap-3">
                                <span className="w-8 h-[2px] bg-primary/20"></span>
                                <span className="text-[10px] font-extrabold text-primary uppercase tracking-[0.3em]">Decision {i + 1}</span>
                              </div>
                              <h4 className="text-xl font-headline font-bold text-on-surface leading-tight group-hover:text-primary transition-colors">
                                {decision.summary}
                              </h4>
                              <p className="text-sm text-on-surface-variant leading-relaxed font-body">
                                {decision.context}
                              </p>
                            </div>
                            <div className="mt-4 pt-4 border-t border-outline-variant/10 flex justify-between items-center translate-y-4 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 transition-all duration-500">
                              {decision.source_file ? (
                                <button
                                  onClick={() => fetchTranscript(decision.source_file)}
                                  className="text-[10px] font-extrabold uppercase tracking-widest text-primary flex items-center gap-2 hover:gap-3 transition-all"
                                >
                                  Source Transcript [{decision.source_index || '?'}] <span className="material-symbols-outlined text-sm">open_in_new</span>
                                </button>
                              ) : (
                                <button className="text-[10px] font-extrabold uppercase tracking-widest text-outline/50 flex items-center gap-2 cursor-not-allowed">
                                  Transcript reference unavailable
                                </button>
                              )}
                            </div>
                          </article>
                        ))
                      ) : (
                        <div className="col-span-full py-24 text-center flex flex-col items-center gap-4 opacity-40">
                          <span className="material-symbols-outlined text-5xl">gavel</span>
                          <p className="text-sm font-bold tracking-widest uppercase">No Strategic Decisions Recorded</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Viewport matched height sizing ensuring user scrolls down slightly to get full screen feel */}
            {activeTab === "chatbot" && (
              <div className="w-full h-[calc(100vh-6rem)] min-h-[600px] animate-in fade-in duration-500 relative">
                <MeetingChatbot meetingId={meeting_id} meetingTitle={heading} transcripts={transcriptNames} />
              </div>
            )}

            {activeTab === "sentiment" && (
              <div className="flex-1 flex flex-col h-full animate-in fade-in duration-500 overflow-y-auto no-scrollbar">
                {isAnalyzingSentiment ? (
                  <div className="flex-1 flex flex-col items-center justify-center py-24 bg-white/50 backdrop-blur-sm rounded-2xl border border-outline-variant/10 shadow-sm text-center">
                    <div className="relative mb-10">
                      <div className="w-24 h-24 border-4 border-rose-100 rounded-full"></div>
                      <div className="w-24 h-24 border-4 border-rose-500 border-t-transparent rounded-full animate-spin absolute top-0 left-0"></div>
                      <span className="material-symbols-outlined text-rose-500 text-3xl absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">psychology</span>
                    </div>
                    <h3 className="text-2xl font-headline font-bold text-primary mb-2">Neural Sentiment Synthesis</h3>
                    <p className="text-slate-500 text-sm max-w-sm font-medium tracking-wide">
                      Analyzing emotional arcs, speaker dynamics, and interpersonal friction...
                    </p>
                  </div>
                ) : sentimentData ? (() => {
                  const currentTranscript = activeSentimentTab !== "overall"
                    ? sentimentData.transcripts.find(t => t.filename === activeSentimentTab)
                    : null;
                  const dialogues = currentTranscript?.dialogues || [];
                  const currentDialogue = dialogues[activeDialogueIndex];
                  const sentConfig = currentDialogue ? (SENTIMENT_CONFIG[currentDialogue.sentiment] || SENTIMENT_CONFIG.Informational) : null;

                  return (
                    <div className="space-y-6 pb-12">
                      {/* Transcript Tab Bar */}
                      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 border-b border-outline-variant/10">
                        <button
                          onClick={() => setActiveSentimentTab("overall")}
                          className={`flex items-center gap-2 px-5 py-3 rounded-t-xl text-[11px] font-extrabold uppercase tracking-[0.15em] transition-all whitespace-nowrap border-b-2 ${
                            activeSentimentTab === "overall"
                              ? "border-primary text-primary bg-white shadow-sm"
                              : "border-transparent text-slate-400 hover:text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          <span className="material-symbols-outlined text-base" style={activeSentimentTab === "overall" ? { fontVariationSettings: "'FILL' 1" } : {}}>monitoring</span>
                          Overall
                        </button>
                        {sentimentData.transcripts.map((t) => (
                          <button
                            key={t.filename}
                            onClick={() => setActiveSentimentTab(t.filename)}
                            className={`flex items-center gap-2 px-5 py-3 rounded-t-xl text-[11px] font-extrabold uppercase tracking-[0.15em] transition-all whitespace-nowrap border-b-2 ${
                              activeSentimentTab === t.filename
                                ? "border-primary text-primary bg-white shadow-sm"
                                : "border-transparent text-slate-400 hover:text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            <span className="material-symbols-outlined text-base" style={activeSentimentTab === t.filename ? { fontVariationSettings: "'FILL' 1" } : {}}>description</span>
                            {t.filename}
                          </button>
                        ))}
                      </div>

                      {/* === OVERALL TAB === */}
                      {activeSentimentTab === "overall" && (
                        <div className="space-y-10 animate-in fade-in duration-300">
                          {/* Overall Vibe Section */}
                          <div>
                            <h3 className="text-2xl font-headline font-normal text-on-surface mb-6">
                              Overall <span className="italic font-playfair font-bold">Vibe</span>
                            </h3>
                            <div className="bg-white rounded-2xl border border-outline-variant/10 shadow-sm overflow-hidden">
                              <div className="grid grid-cols-1 md:grid-cols-12">
                                {/* Vibe Score Gauge */}
                                <div className="md:col-span-5 p-10 flex flex-col items-center justify-center border-r border-outline-variant/10">
                                  <div className="relative mb-6">
                                    <svg className="w-44 h-44 transform -rotate-90">
                                      <circle cx="88" cy="88" r="76" stroke="#e2e8f0" strokeWidth="10" fill="transparent" />
                                      <circle
                                        cx="88" cy="88" r="76"
                                        stroke="#003265"
                                        strokeWidth="10"
                                        fill="transparent"
                                        strokeLinecap="round"
                                        strokeDasharray={477.5}
                                        strokeDashoffset={477.5 - (477.5 * sentimentData.overall.vibe_score) / 100}
                                        className="transition-all duration-1000 ease-out"
                                      />
                                    </svg>
                                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                                      <span className="text-5xl font-headline font-black text-[#003265] leading-none">{sentimentData.overall.vibe_score}%</span>
                                      <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400 mt-1">Vibe Score</span>
                                    </div>
                                  </div>
                                  <p className="text-sm text-slate-500 text-center max-w-[220px] leading-relaxed font-medium">
                                    {sentimentData.overall.tagline}
                                  </p>
                                </div>

                                {/* What Went Well + Areas for Consideration */}
                                <div className="md:col-span-7 p-10 space-y-8">
                                  <div>
                                    <div className="flex items-center gap-2 mb-4">
                                      <span className="material-symbols-outlined text-emerald-600 text-xl">check_circle</span>
                                      <h4 className="text-lg font-headline font-bold text-on-surface">What Went Well</h4>
                                    </div>
                                    <div className="space-y-3 pl-1">
                                      {sentimentData.overall.went_well.split('.').filter(s => s.trim()).map((point, i) => (
                                        <div key={i} className="flex items-start gap-3">
                                          <div className="w-2 h-2 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                                          <p className="text-sm text-slate-600 leading-relaxed">{point.trim()}.</p>
                                        </div>
                                      ))}
                                    </div>
                                  </div>

                                  <div className="border-t border-outline-variant/10 pt-6">
                                    <div className="flex items-center gap-2 mb-4">
                                      <span className="material-symbols-outlined text-amber-500 text-xl">warning</span>
                                      <h4 className="text-lg font-headline font-bold text-on-surface">Areas for Consideration</h4>
                                    </div>
                                    <div className="space-y-3 pl-1">
                                      {sentimentData.overall.improvements.split('.').filter(s => s.trim()).map((point, i) => (
                                        <div key={i} className="flex items-start gap-3">
                                          <div className="w-2 h-2 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                                          <p className="text-sm text-slate-600 leading-relaxed">{point.trim()}.</p>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Emotional Progression */}
                          <div>
                            <h3 className="text-2xl font-headline font-normal text-on-surface mb-6">
                              Emotional <span className="italic font-playfair font-bold">Progression</span>
                            </h3>
                            <div className="space-y-5">
                              {sentimentData.transcripts.map((t, ti) => {
                                const dlgs = t.dialogues || [];
                                const total = dlgs.length;
                                // Build gradient stops from active scores
                                const gradientId = `ep-gradient-${ti}`;
                                const stops = dlgs.map((d, di) => ({
                                  offset: total > 1 ? (di / (total - 1)) * 100 : 50,
                                  color: getActiveSentimentColor(d.active_score)
                                }));

                                return (
                                  <div key={t.filename} className="bg-white rounded-2xl border border-outline-variant/10 shadow-sm p-6">
                                    <div className="flex justify-between items-center mb-4">
                                      <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-lg bg-primary/5 flex items-center justify-center">
                                          <span className="material-symbols-outlined text-primary text-sm">description</span>
                                        </div>
                                        <span className="text-sm font-bold text-on-surface">{t.filename}</span>
                                      </div>
                                      <div className="flex items-center gap-3">
                                        <span className="text-xs text-slate-400 font-medium">{total} dialogues</span>
                                        <span className="px-3 py-1 bg-slate-50 rounded-full text-[10px] font-bold text-slate-500 border border-slate-200/50">{t.vibe_score}% vibe</span>
                                      </div>
                                    </div>
                                    <div className="h-3 w-full rounded-full overflow-hidden bg-slate-100">
                                      <svg width="100%" height="12">
                                        <defs>
                                          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
                                            {stops.map((s, si) => (
                                              <stop key={si} offset={`${s.offset}%`} stopColor={s.color} />
                                            ))}
                                          </linearGradient>
                                        </defs>
                                        <rect width="100%" height="12" rx="6" fill={`url(#${gradientId})`} />
                                      </svg>
                                    </div>
                                    <div className="flex justify-between mt-2 text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                                      <span>Start</span>
                                      <span>End</span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {/* Spider Chart - Interpersonal Dynamics */}
                          <div>
                            <h3 className="text-2xl font-headline font-normal text-on-surface mb-6">
                              Interpersonal <span className="italic font-playfair font-bold">Dynamics</span>
                            </h3>
                            <div className="bg-white rounded-2xl border border-outline-variant/10 shadow-sm overflow-hidden">
                              <div className="grid grid-cols-1 md:grid-cols-12">
                                <div className="md:col-span-5 p-8 flex flex-col items-center justify-center border-r border-outline-variant/10">
                                  <SpiderChart speakers={sentimentData.overall.speaker_profiles} />
                                  {/* Legend */}
                                  <div className="flex flex-wrap justify-center gap-4 mt-6">
                                    {sentimentData.overall.speaker_profiles.map((sp, si) => {
                                      const colors = ['#003265', '#f43f5e', '#10b981', '#f59e0b', '#6366f1', '#06b6d4', '#8b5cf6'];
                                      return (
                                        <div key={si} className="flex items-center gap-2">
                                          <div className="w-3 h-3 rounded-full" style={{ backgroundColor: colors[si % colors.length] }} />
                                          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">{sp.speaker}</span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                                <div className="md:col-span-7 p-8">
                                  <h4 className="text-sm font-bold text-primary uppercase tracking-widest mb-6">Speaker Profiles</h4>
                                  <div className="space-y-6">
                                    {sentimentData.overall.speaker_profiles.map((speaker, idx) => (
                                      <div key={idx} className="space-y-4 pb-6 border-b border-outline-variant/5 last:border-0 last:pb-0">
                                        <div className="flex items-center gap-3">
                                          <div className="w-9 h-9 rounded-lg bg-primary/5 flex items-center justify-center text-xs font-extrabold text-primary border border-primary/10">
                                            {speaker.speaker.split(' ').map(n => n[0]).join('').toUpperCase()}
                                          </div>
                                          <span className="text-sm font-bold text-on-surface">{speaker.speaker}</span>
                                        </div>
                                        <div className="space-y-3">
                                          <SpeakerStat label="Alignment" value={speaker.alignment} color="bg-emerald-500" />
                                          <SpeakerStat label="Pushback" value={speaker.pushback} color="bg-amber-500" />
                                          <SpeakerStat label="Enthusiasm" value={speaker.enthusiasm} color="bg-rose-500" />
                                          <SpeakerStat label="Frustration" value={speaker.frustration} color="bg-slate-700" />
                                          <SpeakerStat label="Action Focus" value={speaker.action_focus} color="bg-blue-600" />
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Recalculate */}
                          <div className="pt-4 flex justify-center">
                            <button
                              onClick={() => handleRunSentimentAnalysis(true)}
                              className="text-[11px] font-bold text-slate-400 hover:text-primary uppercase tracking-[0.2em] transition-all flex items-center gap-2 group"
                            >
                              <span className="material-symbols-outlined text-sm group-hover:rotate-180 transition-transform duration-500">sync</span>
                              Recalculate Intelligence
                            </button>
                          </div>
                        </div>
                      )}

                      {/* === PER-TRANSCRIPT TAB === */}
                      {activeSentimentTab !== "overall" && currentTranscript && (
                        <div className="space-y-8 animate-in fade-in duration-300">
                          {/* Dialogue Viewer Card */}
                          <div className="bg-white rounded-2xl border border-outline-variant/10 shadow-sm overflow-hidden">
                            {dialogues.length > 0 && currentDialogue ? (
                              <>
                                {/* Dialogue Header */}
                                <div className="px-8 pt-8 pb-4">
                                  <div className="flex justify-center mb-6">
                                    <span className="px-4 py-1.5 bg-primary/5 border border-primary/10 rounded-full text-[10px] font-extrabold text-primary uppercase tracking-[0.2em]">
                                      Dialogue #{activeDialogueIndex + 1}
                                    </span>
                                  </div>

                                  {/* Speaker Info */}
                                  <div className="text-center space-y-4 mb-6">
                                    <h4 className="text-xl font-headline font-bold text-on-surface">{currentDialogue.speaker}</h4>
                                    <div className="flex justify-center gap-3">
                                      <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest border ${sentConfig.color}`}>
                                        <span className="material-symbols-outlined text-[10px] mr-1 align-middle" style={{ fontVariationSettings: "'FILL' 1" }}>{sentConfig.icon}</span>
                                        {currentDialogue.sentiment}
                                      </span>
                                      {currentDialogue.active_score > 20 && (
                                        <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold uppercase tracking-widest">High Energy</span>
                                      )}
                                      {currentDialogue.active_score < -20 && (
                                        <span className="px-3 py-1 rounded-full bg-red-50 text-red-700 border border-red-200 text-[10px] font-bold uppercase tracking-widest">High Urgency</span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Dialogue Quote */}
                                  <div className="max-w-2xl mx-auto text-center px-4">
                                    <p className="text-xl md:text-2xl font-playfair italic text-on-surface leading-relaxed">
                                      &ldquo;{currentDialogue.text.length > 250 ? currentDialogue.text.substring(0, 250) + '...' : currentDialogue.text}&rdquo;
                                    </p>
                                  </div>
                                </div>

                                {/* Active Sentiment Bar + Controls */}
                                <div className="px-8 py-6 border-t border-outline-variant/5">
                                  {/* Playback Controls & Info Row */}
                                  <div className="relative flex items-center justify-center mb-5">
                                    <div className="absolute left-0 flex items-center gap-2 flex-shrink-0">
                                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Active Sentiment</span>
                                      <span className="text-sm font-bold" style={{ color: getActiveSentimentColor(currentDialogue.active_score) }}>
                                        {currentDialogue.active_score > 0 ? '+' : ''}{currentDialogue.active_score}% {currentDialogue.active_score >= 0 ? 'Positive' : 'Negative'}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-5">
                                      <button
                                        onClick={() => setActiveDialogueIndex(Math.max(0, activeDialogueIndex - 1))}
                                        disabled={activeDialogueIndex === 0}
                                        className="p-1 text-slate-400 hover:text-primary disabled:opacity-30 transition-colors"
                                      >
                                        <span className="material-symbols-outlined text-xl">skip_previous</span>
                                      </button>
                                      <button
                                        onClick={() => isDialoguePlaying ? stopDialoguePlayback() : startDialoguePlayback(dialogues)}
                                        className="w-12 h-12 bg-[#003265] text-white rounded-full flex items-center justify-center hover:bg-primary/90 transition-all shadow-md active:scale-95"
                                      >
                                        <span className="material-symbols-outlined text-xl">{isDialoguePlaying ? 'pause' : 'play_arrow'}</span>
                                      </button>
                                      <button
                                        onClick={() => setActiveDialogueIndex(Math.min(dialogues.length - 1, activeDialogueIndex + 1))}
                                        disabled={activeDialogueIndex >= dialogues.length - 1}
                                        className="p-1 text-slate-400 hover:text-primary disabled:opacity-30 transition-colors"
                                      >
                                        <span className="material-symbols-outlined text-xl">skip_next</span>
                                      </button>
                                    </div>

                                    <div className="absolute right-0 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                      Midpoint: {activeDialogueIndex + 1}/{dialogues.length}
                                    </div>
                                  </div>

                                  {/* Gradient Timeline Bar */}
                                  <div 
                                    className="relative h-4 w-full cursor-pointer group flex items-center"
                                    onPointerDown={(e) => {
                                      if (dialogues.length <= 1) return;
                                      if (isDialoguePlaying) stopDialoguePlayback();
                                      e.currentTarget.setPointerCapture(e.pointerId);
                                      const updateIdx = (ev) => {
                                        const rect = ev.currentTarget.getBoundingClientRect();
                                        const x = Math.max(0, Math.min(ev.clientX - rect.left, rect.width));
                                        const percentage = x / rect.width;
                                        const newIndex = Math.round(percentage * (dialogues.length - 1));
                                        setActiveDialogueIndex(prev => newIndex !== prev ? newIndex : prev);
                                      };
                                      updateIdx(e);
                                      e.currentTarget.onpointermove = updateIdx;
                                    }}
                                    onPointerUp={(e) => {
                                      e.currentTarget.releasePointerCapture(e.pointerId);
                                      e.currentTarget.onpointermove = null;
                                    }}
                                    onPointerCancel={(e) => {
                                      e.currentTarget.releasePointerCapture(e.pointerId);
                                      e.currentTarget.onpointermove = null;
                                    }}
                                  >
                                    <div className="absolute left-0 right-0 h-3 rounded-full overflow-hidden bg-slate-100 pointer-events-none">
                                      <svg width="100%" height="12">
                                        <defs>
                                          <linearGradient id="dialogue-gradient" x1="0%" y1="0%" x2="100%" y2="0%">
                                            {dialogues.map((d, di) => (
                                              <stop key={di} offset={`${dialogues.length > 1 ? (di / (dialogues.length - 1)) * 100 : 50}%`} stopColor={getActiveSentimentColor(d.active_score)} />
                                            ))}
                                          </linearGradient>
                                        </defs>
                                        <rect width="100%" height="12" rx="6" fill="url(#dialogue-gradient)" />
                                      </svg>
                                    </div>
                                    {/* Position indicator */}
                                    <div
                                      className="absolute pointer-events-none w-4 h-4 bg-white border-2 border-[#003265] rounded-full shadow-md group-hover:scale-125 transition-transform duration-100"
                                      style={{ left: `calc(${dialogues.length > 1 ? (activeDialogueIndex / (dialogues.length - 1)) * 100 : 50}% - 8px)` }}
                                    />
                                  </div>
                                  <div className="flex justify-between mt-2 text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                                    <span>Start</span>
                                    <span>End</span>
                                  </div>
                                </div>
                              </>
                            ) : (
                              <div className="py-16 text-center text-slate-400">
                                <span className="material-symbols-outlined text-4xl mb-3 block">forum</span>
                                <p className="text-sm font-bold uppercase tracking-widest">No Dialogues Extracted</p>
                              </div>
                            )}
                          </div>

                          {/* Session Analysis Card */}
                          <div className="bg-white rounded-2xl border border-outline-variant/10 shadow-sm overflow-hidden">
                            <div className="grid grid-cols-1 md:grid-cols-12">
                              {/* Transcript Vibe Score */}
                              <div className="md:col-span-4 p-8 flex flex-col items-center justify-center border-r border-outline-variant/10">
                                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-[0.2em] mb-6">Overall Vibe Score</h4>
                                <div className="relative mb-4">
                                  <svg className="w-32 h-32 transform -rotate-90">
                                    <circle cx="64" cy="64" r="54" stroke="#e2e8f0" strokeWidth="8" fill="transparent" />
                                    <circle
                                      cx="64" cy="64" r="54"
                                      stroke="#10b981"
                                      strokeWidth="8"
                                      fill="transparent"
                                      strokeLinecap="round"
                                      strokeDasharray={339.3}
                                      strokeDashoffset={339.3 - (339.3 * currentTranscript.vibe_score) / 100}
                                      className="transition-all duration-1000 ease-out"
                                    />
                                  </svg>
                                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                                    <span className="text-3xl font-headline font-black text-[#003265]">{currentTranscript.vibe_score}%</span>
                                  </div>
                                </div>
                                <p className="text-xs text-slate-500 text-center font-medium">{currentTranscript.tagline}</p>
                              </div>

                              {/* Session Analysis Detail */}
                              <div className="md:col-span-8 p-8">
                                <div className="flex items-center gap-2 mb-6">
                                  <span className="material-symbols-outlined text-primary text-lg">analytics</span>
                                  <h4 className="text-lg font-headline font-bold text-on-surface">Session Analysis</h4>
                                </div>
                                <div className="space-y-6">
                                  <div>
                                    <div className="flex items-center gap-2 mb-3">
                                      <span className="material-symbols-outlined text-emerald-600 text-base">check_circle</span>
                                      <span className="text-sm font-bold text-on-surface">What Went Well</span>
                                    </div>
                                    <div className="space-y-2 pl-1">
                                      {currentTranscript.went_well.split('.').filter(s => s.trim()).map((point, i) => (
                                        <div key={i} className="flex items-start gap-3">
                                          <div className="w-2 h-2 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                                          <p className="text-sm text-slate-600 leading-relaxed">{point.trim()}.</p>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                  <div className="border-t border-outline-variant/10 pt-4">
                                    <div className="flex items-center gap-2 mb-3">
                                      <span className="material-symbols-outlined text-amber-500 text-base">error_outline</span>
                                      <span className="text-sm font-bold text-on-surface">Areas for Improvement</span>
                                    </div>
                                    <div className="space-y-2 pl-1">
                                      {currentTranscript.improvements.split('.').filter(s => s.trim()).map((point, i) => (
                                        <div key={i} className="flex items-start gap-3">
                                          <div className="w-2 h-2 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                                          <p className="text-sm text-slate-600 leading-relaxed">{point.trim()}.</p>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Recalculate */}
                          <div className="pt-4 flex justify-center">
                            <button
                              onClick={() => handleRunSentimentAnalysis(true)}
                              className="text-[11px] font-bold text-slate-400 hover:text-primary uppercase tracking-[0.2em] transition-all flex items-center gap-2 group"
                            >
                              <span className="material-symbols-outlined text-sm group-hover:rotate-180 transition-transform duration-500">sync</span>
                              Recalculate Intelligence
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })() : (
                  <div className="flex-1 flex flex-col items-center justify-center py-24 bg-white rounded-2xl border border-outline-variant/10 shadow-sm text-center p-8">
                    <div className="w-24 h-24 bg-rose-50 rounded-3xl flex items-center justify-center text-rose-500 mb-8 border border-rose-100 shadow-sm relative group">
                      <span className="material-symbols-outlined text-5xl transition-transform group-hover:scale-110 duration-300">psychology</span>
                      <div className="absolute -top-2 -right-2 w-6 h-6 bg-rose-500 text-white rounded-full flex items-center justify-center text-[10px] font-bold animate-bounce">!</div>
                    </div>
                    <h3 className="text-3xl font-headline font-bold text-primary mb-4 tracking-tight">Emotional Intelligence Hub</h3>
                    <p className="text-slate-500 max-w-md mb-12 text-lg leading-relaxed font-medium">
                      Unlock the hidden dynamics of your team. Our AI will analyze voice patterns and dialogue to map enthusiasm, alignment, and critical friction points across all transcripts.
                    </p>
                    <button
                      onClick={() => handleRunSentimentAnalysis()}
                      className="bg-primary text-white px-12 py-5 rounded-2xl font-headline font-extrabold text-xs tracking-[0.25em] uppercase hover:bg-primary/90 transition-all shadow-xl shadow-primary/20 active:scale-[0.98] flex items-center gap-4 m3-elevation-2"
                    >
                      <span className="material-symbols-outlined">rocket_launch</span>
                      Run Sentiment Analysis
                    </button>
                    <div className="mt-12 flex items-center gap-10 opacity-40">
                       <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest">
                         <span className="material-symbols-outlined text-sm">bubble_chart</span>
                         Spider Graphs
                       </div>
                       <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest">
                         <span className="material-symbols-outlined text-sm">show_chart</span>
                         Active Sentiment
                       </div>
                       <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest">
                         <span className="material-symbols-outlined text-sm">groups</span>
                         Tone Profiling
                       </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </main>

        {/* Footer Execution (Now shown everywhere) */}
        <footer className="w-full flex flex-col md:flex-row justify-between items-center px-8 md:px-12 py-8 bg-white border-t border-outline-variant/10 text-[10px] tracking-widest uppercase font-bold text-outline/50 relative z-30 shrink-0 mt-auto">
          <div>
            © 2024 Architectural Editor Intelligence
          </div>
          <div className="flex gap-8 mt-4 lg:mt-0">
            <a className="hover:text-primary transition-colors" href="#">Privacy Policy</a>
            <a className="hover:text-primary transition-colors" href="#">Terms of Service</a>
            <a className="hover:text-primary transition-colors" href="#">Help Center</a>
          </div>
        </footer>
      </div>

      {/* Transcript Modal Execution */}
      {viewingTranscript && (
        <div className="fixed inset-0 z-[100] bg-primary-container/30 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest w-full max-w-4xl max-h-[90vh] rounded-2xl shadow-[0_12px_40px_rgba(0,72,141,0.1)] overflow-hidden flex flex-col">
            <header className="px-8 py-6 flex items-center justify-between border-b border-outline-variant/20 bg-surface/50">
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined">notes</span>
                </div>
                <div>
                  <h2 className="font-headline font-bold text-xl text-primary">{viewingTranscript}</h2>
                  <p className="text-xs font-semibold uppercase tracking-widest text-outline">Raw Extracted Text</p>
                </div>
              </div>
              <button onClick={() => setViewingTranscript(null)} className="text-outline hover:text-primary transition-colors p-2 rounded-full hover:bg-surface-container">
                <span className="material-symbols-outlined">close</span>
              </button>
            </header>
            <div className="flex-1 overflow-y-auto p-8 font-mono text-sm leading-relaxed text-on-surface-variant whitespace-pre-wrap">
              {isFetchingTranscript ? (
                <div className="flex flex-col items-center justify-center h-full space-y-4 opacity-50">
                  <span className="material-symbols-outlined animate-spin text-4xl text-primary">sync</span>
                  <p className="tracking-widest uppercase font-bold text-xs">Fetching from server...</p>
                </div>
              ) : (
                transcriptContent
              )}
            </div>
          </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{
        __html: `
        .sidebar-item-active { position: relative; }
        .sidebar-item-active::after { content: ''; position: absolute; right: 0; top: 25%; height: 50%; width: 3px; background-color: #003265; border-radius: 4px 0 0 4px; }
      `}} />
    </div>
  );
};

export default MeetingDetails;