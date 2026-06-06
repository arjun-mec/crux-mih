import React, { useState, useRef, useEffect } from 'react';
import MeetingDetails from './MeetingDetails';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from './firebase';
import AuthModal from './AuthModal';
import Dashboard from './Dashboard';

function App() {
  const [isDragging, setIsDragging] = useState(false);
  const [files, setFiles] = useState([]);
  const [filePreviews, setFilePreviews] = useState({});
  const [isUploading, setIsUploading] = useState(false);
  const [meetingData, setMeetingData] = useState(null);
  const fileInputRef = useRef(null);

  const [user, setUser] = useState(null);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const fetchMeetingData = async (meetingId) => {
    if (!user) return;
    setMeetingData({ isLoading: true });
    window.history.pushState(null, '', `/meeting/${meetingId}`);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`http://localhost:8000/api/meeting/${meetingId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setMeetingData({ ...data, isLoading: false });
      } else {
        window.history.replaceState(null, '', '/');
        setMeetingData(null);
      }
    } catch (err) {
      console.error('Error fetching meeting:', err);
      window.history.replaceState(null, '', '/');
      setMeetingData(null);
    }
  };

  useEffect(() => {
    const handleUrlNavigation = async () => {
      if (!auth.currentUser) return;
      const pathSegments = window.location.pathname.split('/').filter(Boolean);
      if (pathSegments.length === 2 && pathSegments[0] === 'meeting') {
        const meetingIdFromUrl = pathSegments[1];
        try {
          const token = await auth.currentUser.getIdToken();
          const res = await fetch(`http://localhost:8000/api/meeting/${meetingIdFromUrl}`, {
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.ok) {
            const data = await res.json();
            setMeetingData({ ...data, isLoading: false });
          } else {
            window.history.replaceState(null, '', '/');
            setMeetingData(null);
          }
        } catch (err) {
          console.error('Error fetching deep link:', err);
          window.history.replaceState(null, '', '/');
          setMeetingData(null);
        }
      } else {
        setMeetingData(null);
      }
    };

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        handleUrlNavigation();
      }
    });

    window.addEventListener('popstate', handleUrlNavigation);
    return () => {
      unsubscribe();
      window.removeEventListener('popstate', handleUrlNavigation);
    };
  }, []);

  const requireAuth = () => {
    if (!user) {
      setShowAuthModal(true);
      return false;
    }
    return true;
  };

  const handleFiles = (incomingFiles) => {
    if (!requireAuth()) return;
    const validFiles = Array.from(incomingFiles).filter(file =>
      file.name.endsWith('.txt') || file.name.endsWith('.vtt')
    );
    if (validFiles.length > 0) {
      setFiles(prev => {
        const newFiles = [...prev, ...validFiles];
        const unique = [];
        const names = new Set();
        for (const file of newFiles) {
          if (!names.has(file.name)) {
            names.add(file.name);
            unique.push(file);
          }
        }

        const fetchPreviews = async () => {
          try {
            const formData = new FormData();
            unique.forEach(f => formData.append('files', f));
            const token = await auth.currentUser.getIdToken();
            const res = await fetch('http://localhost:8000/api/preview', {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${token}`
              },
              body: formData,
            });
            const data = await res.json();
            if (data.previews) setFilePreviews(data.previews);
          } catch (err) {
            console.error('Preview error:', err);
          }
        };
        fetchPreviews();

        return unique;
      });
    }
  };

  const closeUploadModal = () => {
    setFiles([]);
    setFilePreviews({});
  };

  const onDragOver = (e) => { e.preventDefault(); setIsDragging(true); };
  const onDragLeave = (e) => { e.preventDefault(); setIsDragging(false); };
  const onDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFiles(e.dataTransfer.files);
    }
  };

  const handleUpload = async () => {
    if (files.length === 0) return;
    setIsUploading(true);

    const optimisticMeetingId = crypto.randomUUID();
    window.history.pushState(null, '', `/meeting/${optimisticMeetingId}`);

    setMeetingData({
      isLoading: true,
      files_saved: files.map(f => f.name),
      overall_meeting_details: null,
      transcript_details: null
    });
    closeUploadModal();

    const formData = new FormData();
    files.forEach(file => {
      formData.append('files', file);
    });
    formData.append('meeting_id', optimisticMeetingId);

    try {
      const token = await auth.currentUser.getIdToken();
      const response = await fetch('http://localhost:8000/api/upload', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: formData,
      });
      const data = await response.json();
      if (response.ok) {
        setMeetingData({ ...data, isLoading: false });
      } else {
        alert('Upload failed: ' + (data.error || 'Unknown error'));
        setMeetingData(null);
        window.history.replaceState(null, '', '/');
      }
    } catch (error) {
      console.error('Upload error:', error);
      alert('Failed to connect to the server');
      setMeetingData(null);
      window.history.replaceState(null, '', '/');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 font-body relative overflow-x-hidden selection:bg-primary/10 selection:text-primary">
      {/* Global Progress Bar */}
      {(isUploading || meetingData?.isLoading) && (
        <div className="fixed top-0 left-0 right-0 h-[3px] z-[100] bg-transparent overflow-hidden">
          <div className="h-full bg-primary animate-[progress_1.5s_infinite_linear] shadow-[0_0_10px_rgba(0,72,141,0.5)]"></div>
          <style>{`
            @keyframes progress {
              0% { transform: translateX(-100%); }
              100% { transform: translateX(100%); }
            }
          `}</style>
        </div>
      )}

      {/* Global Hidden Elements */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={(e) => {
          if (requireAuth()) {
            handleFiles(e.target.files);
            e.target.value = '';
          }
        }}
        className="hidden"
        multiple
        accept=".txt,.vtt"
      />

      <div key={meetingData?.meeting_id || 'dashboard'} className="animate-in fade-in h-screen overflow-hidden no-scrollbar flex flex-col">
        {meetingData ? (
          <MeetingDetails
            meetingData={meetingData}
            onBack={() => {
              setMeetingData(null);
              window.history.pushState(null, '', '/');
            }}
            onNewMeeting={() => {
              fileInputRef.current?.click();
            }}
          />
        ) : (
          <>
            {!user && (
              <nav className="fixed top-0 w-full z-50 bg-surface/80 backdrop-blur-xl border-b border-outline-variant/30">
                <div className="flex justify-between items-center px-4 sm:px-8 lg:px-16 py-4 w-full max-w-[1440px] mx-auto">
                  <div className="text-xl font-bold tracking-tight text-primary font-headline flex items-center gap-2 sm:gap-3">
                    <img src="/logo.png" alt="Crux HQ" className="h-6 sm:h-8 w-auto object-contain" />
                    <span className="hidden sm:inline-block">Crux HQ</span>
                  </div>
                  <div className="flex items-center gap-4 sm:gap-10">
                    <button
                      onClick={() => setShowAuthModal(true)}
                      className="text-secondary font-semibold hover:text-primary transition-colors duration-300 text-xs sm:text-sm"
                    >
                      Log In
                    </button>
                    <button
                      onClick={() => setShowAuthModal(true)}
                      className="premium-gradient text-white px-4 sm:px-8 py-2 sm:py-3 rounded-full font-headline font-bold text-[10px] sm:text-xs tracking-widest uppercase m3-elevation-2 active:scale-[0.98] transition-all"
                    >
                      Get Started
                    </button>
                  </div>
                </div>
              </nav>
            )}

            {user ? (
              <Dashboard
                user={user}
                onUploadTrigger={() => fileInputRef.current?.click()}
                onMeetingSelect={fetchMeetingData}
              />
            ) : (
              <main className="pt-24 lg:pt-32 pb-16 h-screen overflow-y-auto no-scrollbar">
                <section className="max-w-[1440px] mx-auto px-8 lg:px-16 mb-20 lg:mb-32">
                  <div className="flex flex-col lg:flex-row gap-24 items-center">
                    <div className="flex-1 space-y-10">
                      <div className="space-y-4">
                        <span className="signature-text text-primary text-xl tracking-wide block">The Architectural Editor</span>
                        <h1 className="text-5xl md:text-6xl font-headline font-bold text-primary leading-[1.15] tracking-tight max-w-2xl">
                          Your meeting history <span className="signature-text font-normal">indexed</span> and <span className="signature-text font-normal">searchable</span>
                        </h1>
                      </div>
                      <p className="text-lg text-secondary max-w-lg leading-relaxed font-medium">
                        The collective memory for your team's most important conversations.
                      </p>
                    </div>
                    <div className="flex-1 w-full max-w-xl">
                      <div
                        className={`bg-surface-container-lowest rounded-2xl p-16 m3-elevation-1 border-2 relative overflow-hidden group transition-all duration-300 ${isDragging ? 'border-primary bg-primary/5' : 'border-outline-variant/10'}`}
                        onDragOver={onDragOver}
                        onDragLeave={onDragLeave}
                        onDrop={onDrop}
                      >
                        <div className="relative z-10 flex flex-col items-center text-center pointer-events-none">
                          <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-8 transition-colors duration-300 ${isDragging ? 'bg-primary text-on-primary' : 'bg-secondary-container text-on-secondary-container'}`}>
                            <span className="material-symbols-outlined text-3xl">cloud_upload</span>
                          </div>
                          <h3 className="font-headline font-bold text-2xl text-primary mb-3">Drop meeting files here</h3>
                          <p className="text-secondary mb-12 text-sm">Supporting .vtt and .txt formats</p>
                          <button
                            onClick={() => {
                              if (requireAuth()) {
                                fileInputRef.current?.click();
                              }
                            }}
                            className="w-full pointer-events-auto bg-primary text-white hover:bg-primary-container hover:text-on-primary-container transition-all py-6 rounded-2xl font-headline font-extrabold text-base uppercase tracking-[0.2em] m3-elevation-2 active:scale-[0.97]"
                          >
                            Browse Files
                          </button>
                          <div className="mt-12 flex items-center gap-8 opacity-50">
                            <div className="flex items-center gap-2">
                              <span className="material-symbols-outlined text-sm">description</span>
                              <span className="text-[10px] font-bold tracking-widest uppercase">transcript.txt</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="material-symbols-outlined text-sm">subtitles</span>
                              <span className="text-[10px] font-bold tracking-widest uppercase">captions.vtt</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                <section className="max-w-[1440px] mx-auto px-8 lg:px-16">
                  <div className="mb-20 flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
                    <div className="max-w-2xl">
                      <h2 className="text-4xl font-headline font-bold text-primary mb-4 tracking-tight">A Semantic Engine for Modern Enterprise</h2>
                      <p className="text-secondary text-lg">Every word is a data point. We map the landscape of your collaboration.</p>
                    </div>
                    <div className="hidden md:block">
                      <span className="signature-text text-primary text-xl tracking-wide">Core Modules</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
                    <div className="md:col-span-8 bg-surface-container-lowest rounded-2xl p-12 flex flex-col md:flex-row gap-12 items-center m3-elevation-1 border border-outline-variant/10 overflow-hidden group">
                      <div className="flex-1 space-y-8">
                        <div className="w-12 h-12 bg-primary-fixed text-on-primary-fixed-variant rounded-xl flex items-center justify-center">
                          <span className="material-symbols-outlined" style={{ fontVariationSettings: "'FILL' 1" }}>auto_awesome</span>
                        </div>
                        <div>
                          <h3 className="text-3xl font-headline font-bold text-primary mb-4">Curated Intelligence</h3>
                          <p className="text-secondary leading-relaxed">Advanced LLM-driven synthesis that distills hours of dialogue into briefings, pivots, and debt assessments.</p>
                        </div>
                        <a className="inline-flex items-center gap-3 text-primary font-bold tracking-widest text-xs uppercase hover:gap-5 transition-all" href="#">
                          Explore Engine <span className="material-symbols-outlined text-sm">arrow_forward</span>
                        </a>
                      </div>
                      <div className="flex-1 relative w-full aspect-video rounded-xl overflow-hidden">
                        <img alt="Data intelligence" className="object-cover w-full h-full grayscale hover:grayscale-0 transition-all duration-700 opacity-90 group-hover:opacity-100" src="https://images.unsplash.com/photo-1551288049-bbbda5366991?auto=format&fit=crop&q=80&w=800" />
                      </div>
                    </div>
                    <div className="md:col-span-4 bg-surface-container-low rounded-2xl p-12 flex flex-col justify-between m3-elevation-1 group">
                      <div className="space-y-8">
                        <div className="w-12 h-12 bg-surface-container-lowest text-primary rounded-xl flex items-center justify-center m3-elevation-1">
                          <span className="material-symbols-outlined">database</span>
                        </div>
                        <div>
                          <h3 className="text-2xl font-headline font-bold text-primary mb-4">Semantic Archive</h3>
                          <p className="text-on-surface-variant text-sm leading-relaxed">Universal search across all historical transcripts using vector-based matching rather than keyword collision.</p>
                        </div>
                      </div>
                      <div className="mt-12 bg-surface-container-lowest/50 p-6 rounded-xl border border-outline-variant/20">
                        <div className="flex items-center gap-3 text-[10px] font-bold text-primary tracking-widest opacity-60 uppercase">
                          <span className="material-symbols-outlined text-base">history</span>
                          Last Indexed: 4m ago
                        </div>
                      </div>
                    </div>

                    <div className="md:col-span-4 bg-surface-container-highest rounded-2xl p-12 flex flex-col group border border-outline-variant/10">
                      <div className="space-y-8 flex-1">
                        <div className="w-12 h-12 bg-surface-container-lowest text-primary rounded-xl flex items-center justify-center m3-elevation-1">
                          <span className="material-symbols-outlined">dynamic_feed</span>
                        </div>
                        <div>
                          <h3 className="text-2xl font-headline font-bold text-primary mb-4">Multi-format Native</h3>
                          <p className="text-on-surface-variant text-sm leading-relaxed">Direct support for Zoom, Teams, and Webex native exports without intermediate transcoding.</p>
                        </div>
                      </div>
                      <div className="mt-12 flex gap-3">
                        <div className="px-4 py-2 bg-surface-container-lowest rounded-lg text-[10px] font-extrabold text-primary border border-outline-variant/20 uppercase tracking-widest">VTT</div>
                        <div className="px-4 py-2 bg-surface-container-lowest rounded-lg text-[10px] font-extrabold text-primary border border-outline-variant/20 uppercase tracking-widest">TXT</div>
                        <div className="px-4 py-2 bg-surface-container-lowest rounded-lg text-[10px] font-extrabold text-primary border border-outline-variant/20 uppercase tracking-widest">JSON</div>
                      </div>
                    </div>
                    <div className="md:col-span-8 bg-primary rounded-2xl p-12 flex flex-col md:flex-row items-center gap-12 text-white overflow-hidden relative m3-elevation-2">
                      <div className="absolute inset-0 opacity-10 pointer-events-none">
                        <img alt="Security" className="w-full h-full object-cover" src="https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&q=80&w=800" />
                      </div>
                      <div className="flex-1 space-y-8 relative z-10">
                        <div className="w-12 h-12 bg-white/10 backdrop-blur-md rounded-xl flex items-center justify-center border border-white/20">
                          <span className="material-symbols-outlined text-white">encrypted</span>
                        </div>
                        <div>
                          <h3 className="text-3xl font-headline font-bold mb-4">Enterprise Privacy</h3>
                          <p className="text-primary-fixed leading-relaxed opacity-90">SOC2 Type II compliant pipeline with zero-retention processing. Your data is used for inference, never for training.</p>
                        </div>
                        <button className="bg-white text-primary px-10 py-4 rounded-xl font-headline font-bold text-xs tracking-widest uppercase hover:bg-primary-fixed transition-colors m3-elevation-1">
                          Security Whitepaper
                        </button>
                      </div>
                      <div className="flex-1 flex justify-center items-center relative z-10">
                        <div className="p-12 border border-white/10 rounded-2xl bg-white/5 backdrop-blur-2xl">
                          <span className="material-symbols-outlined text-6xl text-white opacity-20">shield</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                <footer className="w-full py-8 lg:py-10 px-8 lg:px-16 bg-surface-container-low border-t border-outline-variant/20 mt-12">
                  <div className="flex flex-col justify-between items-start gap-12 w-full max-w-[1440px] mx-auto">
                    <div className="flex flex-col gap-6 items-start">
                      <div className="text-xl font-bold text-primary font-headline tracking-tight flex items-center gap-3">
                        <img src="/logo.png" alt="Crux HQ" className="h-8 w-auto object-contain grayscale opacity-70" />
                        <span>Crux HQ</span>
                      </div>
                      <p className="text-xs uppercase tracking-widest text-secondary max-w-xs leading-relaxed font-semibold text-left">
                        Architecting the future of collaboration. © 2024
                      </p>
                    </div>
                  </div>
                </footer>
              </main>
            )}
          </>
        )}
      </div>

      {/* Global Overlays */}
      {files.length > 0 && (
        <div className="fixed inset-0 z-50 bg-primary-container/20 backdrop-blur-md flex items-center justify-center p-4">
          <section className="bg-surface-container-lowest w-full max-w-2xl rounded-xl shadow-[0_12px_40px_rgba(0,72,141,0.06)] overflow-hidden flex flex-col max-h-[85vh]">
            <header className="px-8 py-6 flex items-center justify-between border-b-0">
              <div>
                <span className="signature-text font-normal italic text-primary text-lg">Verification Stage</span>
                <h2 className="font-headline font-bold text-2xl tracking-tight text-on-surface">Confirm File Upload</h2>
              </div>
              <button onClick={closeUploadModal} className="text-outline hover:text-primary transition-colors">
                <span className="material-symbols-outlined">close</span>
              </button>
            </header>
            <div className="flex-1 overflow-y-auto px-8 pb-8 space-y-8">
              <p className="text-on-surface-variant text-sm leading-relaxed">
                Please review the transcripts detected in your upload. Our <span className="font-semibold text-primary">system</span> has pre-parsed the content for structural insights.
              </p>
              {files.map((file, i) => (
                <article key={i} className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${file.name.endsWith('.vtt') ? 'bg-secondary-fixed text-secondary' : 'bg-primary-fixed text-primary'}`}>
                      <span className="material-symbols-outlined" style={{ fontVariationSettings: "'FILL' 1" }}>{file.name.endsWith('.vtt') ? 'subtitles' : 'description'}</span>
                    </div>
                    <div>
                      <h3 className="font-semibold text-on-surface text-base">{file.name}</h3>
                      <p className="text-xs text-outline uppercase tracking-wider">{file.name.endsWith('.vtt') ? 'WebVTT Captions' : 'Text Document'} • {(file.size / 1024).toFixed(1)} KB</p>
                    </div>
                  </div>
                  <div className={`bg-surface-container-low rounded-lg p-4 font-mono text-xs text-on-surface-variant h-32 overflow-y-auto border-l-2 whitespace-pre-wrap ${file.name.endsWith('.vtt') ? 'border-secondary' : 'border-primary-container'}`}>
                    {filePreviews[file.name] !== undefined ? (
                      <p>{filePreviews[file.name]}</p>
                    ) : (
                      <p className="mb-2 italic opacity-50">Loading preview from backend...</p>
                    )}
                  </div>
                </article>
              ))}
            </div>
            <footer className="px-8 py-6 bg-surface-container flex flex-col md:flex-row-reverse items-center gap-4">
              <button onClick={handleUpload} disabled={isUploading} className={`w-full md:w-auto px-8 py-3 bg-gradient-to-br from-[#003265] to-[#00488D] text-white rounded-lg font-headline font-bold text-sm tracking-widest uppercase shadow-lg shadow-primary-container/20 transition-all ${isUploading ? 'opacity-50 cursor-not-allowed scale-100' : 'hover:scale-[1.02]'}`}>
                {isUploading ? 'Uploading...' : 'Confirm & Upload'}
              </button>
              <button onClick={() => fileInputRef.current?.click()} className="w-full md:w-auto px-8 py-3 bg-transparent text-primary font-headline font-bold text-sm tracking-widest uppercase hover:underline underline-offset-4 decoration-2 transition-all">
                Add More
              </button>
              <div className="hidden md:block flex-1"></div>
              <button onClick={closeUploadModal} className="w-full md:w-auto px-4 py-3 text-outline text-xs uppercase tracking-widest hover:text-error transition-colors">
                Cancel
              </button>
            </footer>
          </section>
        </div>
      )}

      {isUploading && (
        <div className="fixed inset-0 z-[60] bg-white/60 backdrop-blur-sm flex items-center justify-center">
          <div className="text-center font-headline">
            <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
            <p className="text-primary font-bold tracking-widest uppercase text-xs">Analyzing Semantic Patterns...</p>
          </div>
        </div>
      )}

      {showAuthModal && (
        <AuthModal
          onClose={() => setShowAuthModal(false)}
          onSuccess={() => {
            setShowAuthModal(false);
            fileInputRef.current?.click();
          }}
        />
      )}
    </div>
  );
}

export default App;
