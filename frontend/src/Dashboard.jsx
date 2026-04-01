import React, { useState, useEffect } from "react";
import { auth } from "./firebase";
import { signOut } from "firebase/auth";

const Dashboard = ({ user, onUploadTrigger }) => {
  const [meetings, setMeetings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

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

  const handleMeetingClick = (meetingId) => {
    window.location.href = `/meeting/${meetingId}`; // Basic hard navigation to trigger deep link fetch
  };

  return (
    <div className="bg-background font-body text-on-background selection:bg-primary-fixed selection:text-on-primary-fixed antialiased min-h-screen">
      {/* SideNavBar Component */}
      <aside className="fixed left-0 top-0 h-full z-40 flex flex-col py-8 px-6 w-64 border-r-0 bg-slate-100 dark:bg-slate-900 transition-all duration-300">
        <div className="mb-10 flex items-center gap-3 px-2">
          <div className="w-10 h-10 bg-transparent rounded-xl flex items-center justify-center">
            <img src="/logo.png" alt="Crux HQ Logo" className="w-full h-full object-contain drop-shadow-sm" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#00488D] dark:text-blue-400 font-headline leading-tight">Crux HQ</h1>
            <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500 font-bold">Workspace</p>
          </div>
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
      <header className="fixed top-0 right-0 left-0 flex justify-between items-center pl-72 pr-8 h-16 z-30 bg-slate-50/80 dark:bg-slate-950/80 backdrop-blur-md shadow-[0_12px_40px_rgba(0,72,141,0.06)]">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-headline">Main Workspace</span>
          <span className="material-symbols-outlined text-slate-400 text-sm">chevron_right</span>
          <span className="text-sm font-medium text-slate-500">Meetings</span>
        </div>
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3 py-1.5 px-3 bg-white/40 dark:bg-slate-800/40 rounded-full border border-white/50">
            <div className="w-7 h-7 rounded-full bg-primary flex items-center justify-center text-white text-xs font-bold uppercase">
              {user.email.charAt(0)}
            </div>
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100 max-w-[120px] truncate">{user.email}</span>
          </div>
          <button onClick={() => signOut(auth)} className="text-xs font-bold text-error hover:underline transition-all">
            Log Out
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="ml-64 pt-24 min-h-screen aura-grid pb-20">
        <div className="max-w-7xl mx-auto px-8 lg:px-12">
          
          {/* Hero / Header Section */}
          <section className="mb-12">
            <span className="font-headline font-medium text-primary text-sm tracking-widest uppercase mb-2 block">Crux HQ</span>
            <h2 className="text-[3.5rem] font-headline font-extrabold text-on-background tracking-tight leading-[1.1] mb-4">
              Elevate your <span className="font-serif italic text-primary">Strategic</span> vision.
            </h2>
            <p className="text-body-lg text-secondary max-w-2xl leading-[1.6]">
              Our AI-driven workspace synthesizes complex conversations into actionable architectural blueprints for your team's next major milestone.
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
                meetings.map((meeting) => (
                  <div key={meeting.meeting_id} onClick={() => handleMeetingClick(meeting.meeting_id)} className="cursor-pointer group bg-surface-container-lowest p-6 rounded-xl transition-all duration-300 hover:shadow-[0_20px_50px_rgba(0,72,141,0.08)] relative overflow-hidden border border-transparent hover:border-slate-100 flex flex-col h-full">
                    <div className="flex justify-between items-start mb-6">
                      <div className="w-10 h-10 bg-blue-50 text-blue-600 rounded-lg flex items-center justify-center">
                        <span className="material-symbols-outlined">description</span>
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-1 bg-green-50 text-green-700 rounded-md">Processed</span>
                    </div>
                    <h4 className="text-lg font-headline font-bold text-slate-900 mb-2 group-hover:text-primary transition-colors">{meeting.heading}</h4>
                    <div className="flex items-center gap-4 text-sm text-slate-400 mb-8 mt-auto">
                      <div className="flex items-center gap-1">
                        <span className="material-symbols-outlined text-sm">schedule</span>
                        <span>{meeting.date}</span>
                      </div>
                    </div>
                    <button className="text-primary font-bold text-sm tracking-widest uppercase flex items-center gap-2 transition-all hover:translate-x-1 mt-auto pt-4">
                      View Intelligence <span className="material-symbols-outlined text-[18px]">chevron_right</span>
                    </button>
                  </div>
                ))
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
      <style dangerouslySetInnerHTML={{__html: `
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
