import React, { useState, useEffect } from "react";
import { auth } from "./firebase";
import { signOut, updateProfile } from "firebase/auth";

const Dashboard = ({ user, onUploadTrigger, onMeetingSelect }) => {
  const [meetings, setMeetings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    const fetchMeetings = async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch("http://localhost:8000/api/meetings", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setMeetings(data.meetings || []);
        }
      } catch (err) {
        console.error("Error fetching meetings:", err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchMeetings();
  }, [user]);

  const [isEditingName, setIsEditingName] = useState(false);
  const [newName, setNewName] = useState(user.displayName || "");
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);

  const handleNameUpdate = async () => {
    if (!newName.trim()) {
      setIsEditingName(false);
      setNewName(user.displayName || "");
      return;
    }
    try {
      await updateProfile(auth.currentUser, { displayName: newName });
      setIsEditingName(false);
    } catch (err) {
      console.error("Error updating name:", err);
    }
  };

  const handleDeleteMeeting = async (meetingId) => {
    try {
      const token = await user.getIdToken();
      const res = await fetch(`http://localhost:8000/api/meeting/${meetingId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setMeetings(prev => prev.filter(m => m.meeting_id !== meetingId));
        setDeleteConfirmId(null);
      }
    } catch (err) {
      console.error("Error deleting meeting:", err);
    }
  };

  const handleMeetingClick = (meetingId) => {
    onMeetingSelect(meetingId);
  };

  return (
    <div className="bg-background font-body text-on-background selection:bg-primary-fixed selection:text-on-primary-fixed antialiased min-h-screen">
      {/* Mobile Menu Overlay */}
      {isMobileMenuOpen && (
        <div 
          className="fixed inset-0 bg-black/20 z-40 lg:hidden backdrop-blur-sm transition-opacity"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* SideNavBar Component */}
      <aside className={`fixed left-0 top-0 h-full z-50 flex flex-col py-8 px-6 w-64 border-r-0 bg-slate-100 dark:bg-slate-900 transition-transform duration-300 shadow-2xl lg:shadow-none ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="mb-10 flex items-center justify-between px-2">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-transparent rounded-xl flex items-center justify-center">
              <img src="/logo.png" alt="Crux HQ Logo" className="w-full h-full object-contain drop-shadow-sm" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#00488D] dark:text-blue-400 font-headline leading-tight">Crux HQ</h1>
              <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500 font-bold">Workspace</p>
            </div>
          </div>
          <button 
            className="lg:hidden text-slate-500 p-2 rounded-lg hover:bg-slate-200"
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
        <nav className="flex-1 space-y-2 mt-4 px-2">
          <a href="#" className="flex items-center gap-4 px-4 py-3 bg-white text-primary rounded-xl font-bold text-sm shadow-sm relative overflow-hidden group">
            <span className="absolute right-0 top-0 bottom-0 w-1 bg-primary rounded-l-full"></span>
            <span className="material-symbols-outlined text-[20px]" style={{ fontVariationSettings: '"FILL" 1' }}>dashboard</span>
            Overview
          </a>
        </nav>
        <div className="mt-auto pt-6 px-4">
          <button onClick={onUploadTrigger} className="w-full flex items-center justify-center gap-2 bg-[#00488D] text-white py-3.5 rounded-xl font-bold text-sm hover:bg-[#003265] transition-colors shadow-md">
            <span className="material-symbols-outlined text-[20px]">add</span>
            New Meeting
          </button>
        </div>
      </aside>

      {/* TopAppBar Component */}
      <header className="fixed top-0 right-0 left-0 flex justify-between items-center pl-4 lg:pl-72 pr-4 lg:pr-8 h-16 z-30 bg-slate-50/80 dark:bg-slate-950/80 backdrop-blur-md shadow-[0_12px_40px_rgba(0,72,141,0.06)]">
        <div className="flex items-center gap-2">
          <button 
            className="lg:hidden p-2 mr-1 text-slate-500 rounded-lg hover:bg-slate-200 transition-colors"
            onClick={() => setIsMobileMenuOpen(true)}
          >
            <span className="material-symbols-outlined">menu</span>
          </button>
          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-headline hidden sm:block">Main Workspace</span>
          <span className="material-symbols-outlined text-slate-400 text-sm hidden sm:block">chevron_right</span>
          <span className="text-sm font-medium text-slate-500">Meetings</span>
        </div>
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3 py-1.5 px-3 bg-white/40 dark:bg-slate-800/40 rounded-full border border-white/50 group hover:bg-white/60 transition-colors">
            <div className="w-7 h-7 rounded-full bg-primary flex items-center justify-center text-white text-xs font-bold uppercase transition-all group-hover:scale-105">
              {newName ? newName.charAt(0) : user.email.charAt(0)}
            </div>
            {isEditingName ? (
              <input
                type="text"
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onBlur={handleNameUpdate}
                onKeyDown={(e) => e.key === 'Enter' && handleNameUpdate()}
                className="text-sm font-bold text-slate-900 dark:text-slate-100 bg-transparent border-b border-primary/50 focus:outline-none w-[120px]"
              />
            ) : (
              <span
                onClick={() => setIsEditingName(true)}
                className="text-sm font-bold text-slate-900 dark:text-slate-100 max-w-[120px] truncate cursor-pointer hover:text-primary transition-colors flex items-center gap-1"
              >
                {newName || user.email}
                <span className="material-symbols-outlined text-xs opacity-0 group-hover:opacity-100 transition-opacity">edit</span>
              </span>
            )}
          </div>
          <button onClick={() => signOut(auth)} className="text-xs font-bold text-error hover:underline transition-all">
            Log Out
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="ml-0 lg:ml-64 pt-20 lg:pt-24 h-screen overflow-y-auto aura-grid pb-20 no-scrollbar">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 mt-4 lg:mt-0">

          {/* Hero / Header Section */}
          <section className="mb-8 lg:mb-12">
            <span className="font-headline font-medium text-primary text-sm tracking-widest uppercase mb-2 block">Crux HQ</span>
            <h2 className="text-3xl md:text-[3.5rem] font-headline font-extrabold text-on-background tracking-tight leading-[1.1] mb-4">
              Welcome back, <span className="text-primary italic font-serif">{newName?.split(' ')[0] || 'Strategic'}</span>.
            </h2>
            <p className="text-body-lg text-secondary max-w-2xl leading-[1.6]">
              Elevate your vision with AI-driven insights that synthesize complex conversations into actionable architectural blueprints.
            </p>
          </section>

          {/* Bento Grid - New Meeting Section */}
          <section className="grid grid-cols-1 md:grid-cols-12 gap-8 mb-16">

            {/* Primary Action Card */}
            <div className="md:col-span-8 group relative overflow-hidden bg-primary rounded-xl p-8 transition-transform duration-300 hover:scale-[1.01]">
              <div className="absolute top-0 right-0 w-64 h-64 bg-primary-container/20 rounded-full -mr-20 -mt-20 blur-3xl"></div>
              <div className="relative z-10 h-full flex flex-col justify-between">
                <div>
                  <div className="w-12 h-12 bg-white/10 rounded-lg flex items-center justify-center text-white mb-6">
                    <span className="material-symbols-outlined text-3xl">add_circle</span>
                  </div>
                  <h3 className="text-3xl font-headline font-bold text-white mb-2">New Meeting Intelligence</h3>
                  <p className="text-primary-fixed-dim max-w-md text-lg">Upload your latest transcript to generate executive summaries, action items, and sentiment analysis.</p>
                </div>
                <div className="mt-12 flex items-center gap-4">
                  <button onClick={onUploadTrigger} className="bg-white text-primary px-8 py-3 rounded-xl font-headline font-bold text-sm tracking-widest uppercase transition-all hover:bg-primary-fixed">
                    Upload Transcripts
                  </button>
                </div>
              </div>
            </div>

            {/* Secondary Info Card */}
            <div className="md:col-span-4 bg-surface-container-lowest rounded-xl p-8 flex flex-col justify-between shadow-[0_12px_40px_rgba(0,72,141,0.06)]">
              <div>
                <div className="flex items-center gap-2 mb-4">
                  <span className="material-symbols-outlined text-primary" style={{ fontVariationSettings: '"FILL" 1' }}>bolt</span>
                  <span className="text-xs font-bold uppercase tracking-widest text-slate-400">Quick Stats</span>
                </div>
                <div className="space-y-6">
                  <div>
                    <p className="text-3xl font-headline font-bold text-primary">{meetings.length || 0}</p>
                    <p className="text-sm text-slate-500">Meetings Analyzed</p>
                  </div>
                  <div>
                    <p className="text-3xl font-headline font-bold text-primary">
                      {meetings.reduce((sum, m) => sum + (m.total_word_count || 0), 0) >= 1000 ?
                        `~${(meetings.reduce((sum, m) => sum + (m.total_word_count || 0), 0) / 1000).toFixed(1)}k` :
                        meetings.reduce((sum, m) => sum + (m.total_word_count || 0), 0)}
                    </p>
                    <p className="text-sm text-slate-500">Words Analyzed</p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Your Meetings Section */}
          <section>
            <div className="flex items-end justify-between mb-8">
              <div>
                <h3 className="text-2xl font-headline font-bold text-on-background">Your Meetings</h3>
                <p className="text-slate-500 mt-1">Manage and revisit your historical workspace intelligence.</p>
              </div>
              <div className="flex items-center gap-3">
                <button className="p-2 bg-surface-container-high rounded-lg text-slate-600">
                  <span className="material-symbols-outlined">filter_list</span>
                </button>
                <button className="p-2 bg-surface-container-high rounded-lg text-slate-600">
                  <span className="material-symbols-outlined">sort</span>
                </button>
              </div>
            </div>

            {/* Meeting Items Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {isLoading ? (
                <div className="col-span-full py-12 flex justify-center opacity-50">
                  <span className="material-symbols-outlined animate-spin text-4xl text-primary">sync</span>
                </div>
              ) : meetings.length === 0 ? (
                <div className="col-span-full py-12 text-center text-slate-400">
                  No meetings found. Upload a transcript to get started!
                </div>
              ) : (
                meetings.map((meeting, index) => (
                  <div 
                    key={meeting.meeting_id} 
                    style={{ animationDelay: `${index * 80}ms` }}
                    className="animate-in fade-in slide-in-from-bottom group bg-surface-container-lowest p-6 rounded-xl transition-all duration-300 hover:shadow-[0_20px_50px_rgba(0,72,141,0.08)] relative overflow-hidden border border-transparent hover:border-slate-100 flex flex-col h-full"
                  >
                    <div className="flex justify-between items-start mb-6">
                      <div className="w-10 h-10 bg-blue-50 text-blue-600 rounded-lg flex items-center justify-center">
                        <span className="material-symbols-outlined">description</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-1 bg-green-50 text-green-700 rounded-md">Processed</span>
                        <button
                          onClick={(e) => { e.stopPropagation(); setDeleteConfirmId(meeting.meeting_id); }}
                          className="w-8 h-8 flex items-center justify-center text-outline hover:text-error hover:bg-error/10 rounded-lg transition-all opacity-0 group-hover:opacity-100"
                        >
                          <span className="material-symbols-outlined text-[18px]">delete</span>
                        </button>
                      </div>
                    </div>
                    <div onClick={() => handleMeetingClick(meeting.meeting_id)} className="cursor-pointer flex-1 flex flex-col">
                      <h4 className="text-lg font-headline font-bold text-slate-900 mb-2 group-hover:text-primary transition-colors">{meeting.heading}</h4>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-sm text-slate-400 mb-8 mt-auto">
                        <div className="flex items-center gap-1">
                          <span className="material-symbols-outlined text-sm">schedule</span>
                          <span>{meeting.date}</span>
                        </div>
                      </div>
                      <button className="text-primary font-bold text-sm tracking-widest uppercase flex items-center gap-2 transition-all hover:translate-x-1 mt-auto pt-4 border-t border-slate-100">
                        View Intelligence <span className="material-symbols-outlined text-[18px]">chevron_right</span>
                      </button>
                    </div>
                  </div>
                ))
              )}

              {/* Delete Confirmation Overlay */}
              {deleteConfirmId && (
                <div className="fixed inset-0 z-[100] bg-primary-container/20 backdrop-blur-sm flex items-center justify-center p-4">
                  <div className="bg-surface-container-lowest w-full max-w-sm rounded-2xl shadow-[0_12px_40px_rgba(0,0,0,0.1)] p-8 text-center animate-in zoom-in duration-200">
                    <div className="w-16 h-16 bg-error/10 text-error rounded-full flex items-center justify-center mx-auto mb-6">
                      <span className="material-symbols-outlined text-3xl">delete_forever</span>
                    </div>
                    <h3 className="text-xl font-headline font-bold text-slate-900 mb-2">Delete Meeting?</h3>
                    <p className="text-sm text-slate-500 mb-8 leading-relaxed">
                      This action will permanently remove all intelligence data, transcripts, and archived files for this meeting.
                    </p>
                    <div className="flex flex-col gap-3">
                      <button
                        onClick={() => handleDeleteMeeting(deleteConfirmId)}
                        className="w-full bg-error text-white py-3 rounded-xl font-headline font-bold text-sm tracking-widest uppercase hover:bg-error/90 transition-all shadow-md active:scale-95"
                      >
                        Delete Permanently
                      </button>
                      <button
                        onClick={() => setDeleteConfirmId(null)}
                        className="w-full bg-surface-container-high text-slate-600 py-3 rounded-xl font-headline font-bold text-sm tracking-widest uppercase hover:bg-slate-200 transition-all"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Add New Meeting Ghost Card */}
              <div onClick={onUploadTrigger} className="group border-2 border-dashed border-slate-200 p-6 rounded-xl transition-all duration-300 hover:border-primary/40 hover:bg-white/50 flex flex-col items-center justify-center text-center cursor-pointer min-h-[250px]">
                <div className="w-12 h-12 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mb-4 group-hover:bg-primary/10 group-hover:text-primary transition-all">
                  <span className="material-symbols-outlined text-3xl">add</span>
                </div>
                <p className="font-headline font-bold text-slate-400 group-hover:text-primary transition-all">New Workspace</p>
                <p className="text-xs text-slate-400 mt-1">Start from blank canvas</p>
              </div>

            </div>
          </section>

        </div>
      </main>
      <style dangerouslySetInnerHTML={{
        __html: `
        .aura-grid {
            background-image: 
                linear-gradient(to right, rgba(0, 72, 141, 0.03) 1px, transparent 1px),
                linear-gradient(to bottom, rgba(0, 72, 141, 0.03) 1px, transparent 1px);
            background-size: 40px 40px;
        }
      `}} />
    </div>
  );
};

export default Dashboard;
