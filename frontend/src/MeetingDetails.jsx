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
      <div className="flex-1 flex flex-col h-screen pl-20 lg:pl-64 w-full max-w-full box-border overflow-hidden">
        {/* TopNavBar Execution */}
        <header className="sticky top-0 w-full z-30 flex justify-between items-center px-8 h-16 bg-white/80 backdrop-blur-md border-b border-outline-variant/10 font-headline text-sm shrink-0">
          <div className="flex items-center gap-6">
            <button onClick={onBack} className="flex items-center gap-2 text-outline hover:text-primary transition-colors group">
              <span className="material-symbols-outlined text-lg">arrow_back</span>
              <span className="font-medium">Back to Meetings</span>
            </button>
            <div className="h-4 w-[1px] bg-outline-variant/30"></div>
            <div className="flex items-center gap-2 max-w-xs md:max-w-md truncate">
              <h2 className="text-sm font-bold text-primary truncate">Workspace / {heading}</h2>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button className="p-2 text-outline hover:bg-surface-container rounded-lg transition-colors">
              <span className="material-symbols-outlined">share</span>
            </button>
            <button className="p-2 text-outline hover:bg-surface-container rounded-lg transition-colors">
              <span className="material-symbols-outlined">more_vert</span>
            </button>
            <button className="bg-primary text-white px-5 py-2 rounded-lg text-xs font-bold tracking-wide shadow-sm hover:shadow-md hover:bg-primary/90 transition-all ml-2">
              Export Report
            </button>
          </div>
        </header>

        {/* Canvas Area */}
        <main ref={mainCanvasRef} className="p-8 lg:px-12 flex flex-col pb-12 overflow-y-auto max-w-7xl mx-auto w-full flex-1 break-words relative no-scrollbar">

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
                      <div className="flex items-center gap-3 group cursor-pointer" onClick={() => setIsEditingHeading(true)}>
                        <h1 className="text-4xl md:text-5xl font-headline font-extrabold tracking-tight text-on-surface">
                          {heading}
                        </h1>
                        <span className="material-symbols-outlined text-outline opacity-0 group-hover:opacity-100 transition-opacity">edit</span>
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
                  ? "Consolidated executive summary and archive of transcript intelligence."
                  : activeTab === "decisions"
                    ? "Automated AI synthesis of transcript data into structured strategic milestones."
                    : activeTab === "sentiment"
                      ? "Visualizing the emotional landscape and interpersonal dynamics of the conversation."
                      : "Deep-dive into transcript intelligence through citation-backed conversational logic."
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
                    <div className="flex items-center gap-4">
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
                          <span>Export Hub</span>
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
              <div className="h-[600px] flex flex-col items-center justify-center bg-white rounded-2xl border border-outline-variant/10 shadow-sm text-center p-8 animate-in fade-in zoom-in duration-500">
                <div className="w-20 h-20 bg-rose-50 rounded-2xl flex items-center justify-center text-rose-50 mb-6 border border-rose-100">
                  <span className="material-symbols-outlined text-4xl text-rose-500">bar_chart</span>
                </div>
                <h3 className="text-2xl font-headline font-bold text-on-surface mb-2">Sentiment Intelligence</h3>
                <p className="text-on-surface-variant max-w-md mb-8">
                  Visualize the emotional arc of the meeting. Understand team alignment, pinpoint tension, and measure overall engagement levels across transcripts.
                </p>
                <button className="bg-rose-500 text-white px-8 py-3 rounded-xl font-bold text-sm tracking-widest uppercase hover:bg-rose-600 transition-all opacity-50 cursor-not-allowed">
                  Coming Soon
                </button>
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