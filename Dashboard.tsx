import { useState, useEffect, useRef } from 'react';
import { Patient } from '@/types/patient';
import { SensorGraph } from './SensorGraph';
import { EventLog } from './EventLog';
import { Login } from '../Login';
import { UserMenu } from '../UserMenu';
import { ProfileSettingsModal } from '../ProfileSettingsModal';
import { BrandingHeader } from '../ui/BrandingHeader';

const API_URL = "http://192.168.0.25:8000";

const calculateBMI = (weight: number, height: number) => {
  if (!weight || !height || height === 0) return '-';
  const heightInMeters = height / 100;
  return (weight / (heightInMeters * heightInMeters)).toFixed(1);
};

export const Dashboard = () => {
  const [token, setToken] = useState<string | null>(null);
  const [username, setUsername] = useState<string>('');
  
  const [viewMode, setViewMode] = useState<'table' | 'detail'>('table');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  
  const [patients, setPatients] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  
  const [currentPage, setCurrentPage] = useState<number>(1);
  const ITEMS_PER_PAGE = 6;
  
  const [devicesData, setDevicesData] = useState<Record<string, any>>({});
  
  const [accData, setAccData] = useState<any[]>([]);
  const [gyroData, setGyroData] = useState<any[]>([]);
  const [status, setStatus] = useState("Waiting...");
  
  const [currentRisk, setCurrentRisk] = useState<string>('Normal'); 
  const [currentSVM, setCurrentSVM] = useState<number>(0.0);
  const [aiConfidence, setAiConfidence] = useState<string>("0"); 
  const [events, setEvents] = useState<any[]>([]);

  const lastLoggedRisk = useRef<string>('Normal');

  const [showModal, setShowModal] = useState(false);
  const [isViewMode, setIsViewMode] = useState(true);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [isEdit, setIsEdit] = useState(false);
  
  const [form, setForm] = useState({ id: '', name: '', age: '', gender: 'Male', weight: '', height: '', treatmentHistory: '', image: '', deviceId: '' });

  useEffect(() => {
    const savedToken = localStorage.getItem('token');
    const savedUsername = localStorage.getItem('username');
    if (savedToken && savedUsername) {
      setToken(savedToken);
      setUsername(savedUsername);
    }
    setIsLoading(false);
  }, []);

  const handleLoginSuccess = (t: string, u: string) => {
    setToken(t);
    setUsername(u);
    localStorage.setItem('token', t);
    localStorage.setItem('username', u);
  };

  const handleLogout = () => {
    setToken(null);
    localStorage.removeItem('token');
    localStorage.removeItem('username');
  };

  const authFetch = (url: string, opts: any = {}) =>
    fetch(url, { ...opts, headers: { ...opts.headers, 'Authorization': `Bearer ${token}` } });

  const loadData = async () => {
    if (!token) return;
    try {
      const res = await authFetch(`${API_URL}/api/patients`);
      if (res.status === 401) { handleLogout(); return; }
      const data = await res.json();
      const formatted = data.map((p: any) => ({
        ...p, 
        treatmentHistory: p.treatment_history || '', 
        riskLevel: p.risk_level || 'Low', 
        image: p.image || '',
        deviceId: p.device_id || '' 
      }));
      setPatients(formatted);
    } catch (e) { }
  };

  useEffect(() => {
    const totalPages = Math.ceil(patients.length / ITEMS_PER_PAGE);
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(totalPages);
    }
  }, [patients.length, currentPage]);

  useEffect(() => { if (token) loadData(); }, [token]);

  // 🟢 1. จัดการข้อมูล AI รวบ Risk และ High Risk เป็นสีแดง
  useEffect(() => {
    if (!token) return;
    const interval = setInterval(async () => {
      try {
        const res = await authFetch(`${API_URL}/api/data`);
        if (res.status === 401) return;
        
        const allData = await res.json();
        setDevicesData(allData); 

        if (selectedId && viewMode === 'detail') {
           const sel = patients.find(p => p.id === selectedId);
           
           if (sel && sel.deviceId && allData[sel.deviceId]) {
               const myDevice = allData[sel.deviceId];
               setStatus(myDevice.status);

               if (myDevice.status === "Connected") {
                   const time = new Date().toLocaleTimeString();
                   
                   setCurrentSVM(myDevice.acc_svm);
                   
                   // รวบ Risk และ High Risk ให้โชว์เป็นคำว่า "Risk" อย่างเดียว
                   const rawRisk = myDevice.risk_label;
                   const isRisk = (rawRisk === "High Risk" || rawRisk === "Risk");
                   const displayRisk = isRisk ? "Risk" : "Normal";
                   
                   setCurrentRisk(displayRisk);
                   setAiConfidence(myDevice.confidence);

                   setAccData(p => [...p, { time, value: myDevice.acc_svm }].slice(-600));
                   setGyroData(p => [...p, { time, value: myDevice.gyro_svm }].slice(-600));

                   // บันทึก Log เมื่อเป็น Risk (กันการลงซ้ำรัวๆ)
                   if (isRisk && lastLoggedRisk.current !== "Risk") {
                       setEvents(prev => [{ id: Date.now(), time, type: 'Predicted Risk', value: `Risk | Conf: ${myDevice.confidence}%` }, ...prev].slice(0, 50));
                       lastLoggedRisk.current = "Risk";
                   } else if (!isRisk) {
                       lastLoggedRisk.current = "Normal";
                   }
               }
           } else {
               setStatus(sel && !sel.deviceId ? "No Device Paired" : "Disconnected");
           }
        }
      } catch {}
    }, 40);
    return () => clearInterval(interval);
  }, [selectedId, token, viewMode, patients]);

  const handlePatientSelect = (id: string) => {
    setSelectedId(id);
    setViewMode('detail');
    setAccData([]); setGyroData([]); setEvents([]);
    setCurrentRisk('Normal'); setCurrentSVM(0); setAiConfidence("0"); lastLoggedRisk.current = 'Normal';
  };

  const handleGoHome = () => {
    setViewMode('table');
    setSelectedId(null);
    setAccData([]); setGyroData([]); setEvents([]);
    setCurrentRisk('Normal'); setCurrentSVM(0); setAiConfidence("0"); setStatus("Waiting..."); lastLoggedRisk.current = 'Normal';
  };

  const openView = (p: any) => { 
    setIsEdit(true); setIsViewMode(true); 
    setForm({ id: p.id, name: p.name, age: p.age.toString(), gender: p.gender, weight: p.weight?.toString() || '', height: p.height?.toString() || '', treatmentHistory: p.treatmentHistory, image: p.image || '', deviceId: p.deviceId || '' }); 
    setShowModal(true); 
  };
  
  const openCreate = () => { 
    setIsEdit(false); setIsViewMode(false); 
    setForm({ id: '', name: '', age: '', gender: 'Male', weight: '', height: '', treatmentHistory: '', image: '', deviceId: '' }); 
    setShowModal(true); 
  };
  
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => { const file = e.target.files?.[0]; if (file) { const reader = new FileReader(); reader.onloadend = () => { setForm({ ...form, image: reader.result as string }); }; reader.readAsDataURL(file); } };
  
  const handleSave = async () => { 
    if (!form.name || !form.age) return alert("Please fill in all required fields."); 
    const payload = { 
      id: isEdit ? form.id : Date.now().toString(), 
      name: form.name, 
      age: parseInt(form.age), 
      gender: form.gender, 
      weight: parseFloat(form.weight) || 0, 
      height: parseFloat(form.height) || 0, 
      hn: isEdit ? patients.find(p => p.id === form.id)?.hn : `HN-${Math.floor(Math.random() * 9999)}`, 
      treatment_history: form.treatmentHistory, 
      risk_level: 'Low', 
      image: form.image,
      device_id: form.deviceId 
    }; 
    await authFetch(`${API_URL}/api/patients${isEdit ? '/' + form.id : ''}`, { method: isEdit ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }); 
    await loadData(); 
    setShowModal(false); 
  };
  
  const handleDelete = async (id: string) => { if (confirm("Are you sure you want to delete this patient permanently?")) { await authFetch(`${API_URL}/api/patients/${id}`, { method: 'DELETE' }); await loadData(); if(selectedId === id) handleGoHome(); setShowModal(false); } };

  if (isLoading) return <div className="h-screen flex items-center justify-center text-slate-400">Loading...</div>;
  if (!token) return <Login onLoginSuccess={handleLoginSuccess} />;

  const sel = patients.find(p => p.id === selectedId);

  const totalPages = Math.ceil(patients.length / ITEMS_PER_PAGE);
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const currentPatients = patients.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  const emptySlotsCount = ITEMS_PER_PAGE - currentPatients.length;

  return (
    <div className="flex h-screen bg-slate-50 font-sans overflow-hidden">
      <div className={`${isSidebarOpen && viewMode === 'detail' ? 'w-72 border-r' : 'w-0 border-none'} bg-white flex flex-col z-10 shadow-sm shrink-0 transition-all duration-300 overflow-hidden`}>
        <div className="p-4 border-b flex justify-between items-center bg-slate-100 h-16 min-w-[288px]">
          <h2 className="font-bold text-slate-700">Patient List</h2>
          <button onClick={openCreate} className="bg-blue-600 text-white px-2 py-1 rounded text-xs hover:bg-blue-700 font-medium">+ New</button>
        </div>
        <div className="flex-1 overflow-y-auto min-w-[288px]">
          {/* 🟢 2. Sidebar ปรับสีจุดแจ้งเตือนให้ใช้สีแดงแทน */}
          {patients.map(p => {
            const myDevice = p.deviceId && devicesData[p.deviceId] ? devicesData[p.deviceId] : null;
            const isConnected = myDevice?.status === "Connected";
            
            const rawRisk = isConnected ? myDevice.risk_label : "Offline";
            const displayRisk = (rawRisk === "High Risk" || rawRisk === "Risk") ? "Risk" : rawRisk;

            let dotColor = "bg-slate-300"; // ไม่ได้ต่อเครื่อง
            if (displayRisk === 'Risk') {
              dotColor = "bg-red-500 animate-pulse shadow-[0_0_8px_rgba(239,68,68,0.8)]";
            } else if (displayRisk === 'Normal') {
              dotColor = "bg-green-500";
            }

            return (
              <div key={p.id} onClick={() => handlePatientSelect(p.id)} className={`p-4 border-b cursor-pointer transition group ${selectedId === p.id ? 'bg-blue-50 border-l-4 border-l-blue-600' : 'hover:bg-slate-50'}`}>
                <div className="flex items-center gap-3 overflow-hidden">
                  <div 
                    className={`w-3 h-3 rounded-full shrink-0 ${dotColor}`} 
                    title={isConnected ? `Status: ${displayRisk}` : 'Status: Offline'}
                  ></div>
                  <div className="font-medium text-slate-800 truncate">{p.name}</div>
                </div>
                <div className="text-[11px] text-slate-400 mt-1 pl-6 flex justify-between">
                  {p.hn}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex-1 flex flex-col overflow-hidden min-w-0 h-full">
        <div className="h-16 bg-white border-b px-6 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-4">
            {viewMode === 'detail' && (
              <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="p-2 rounded-full hover:bg-slate-100 text-slate-600 transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-6 h-6"><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" /></svg>
              </button>
            )}
            <div onClick={handleGoHome} className="cursor-pointer hover:opacity-80 transition-opacity">
              <BrandingHeader variant="dashboard" />
            </div>
          </div>
          <div className="flex items-center gap-4">
            {viewMode === 'detail' && (
              <div className={`px-3 py-1 rounded-full text-xs font-medium border flex items-center gap-2 ${status === 'Connected' ? 'bg-green-50 text-green-700 border-green-200' : status === 'No Device Paired' ? 'bg-yellow-50 text-yellow-700 border-yellow-200' : 'bg-slate-50 text-slate-600 border-slate-200'}`}>
                <span className={`w-2 h-2 rounded-full ${status === 'Connected' ? 'bg-green-500' : status === 'No Device Paired' ? 'bg-yellow-500' : 'bg-slate-400'}`}></span>
                Sensor: {status}
              </div>
            )}
            <UserMenu username={username} onLogout={handleLogout} onOpenProfile={() => setShowProfileModal(true)} />
          </div>
        </div>

        <div className="flex-1 flex flex-col p-4 overflow-hidden bg-slate-50 relative">
          
          {viewMode === 'table' && (
            <div className="max-w-7xl mx-auto w-full h-full flex flex-col">
              <div className="flex justify-between items-center mb-3 shrink-0">
                <div>
                  <h1 className="text-xl font-bold text-slate-800">Patients Overview</h1>
                  <p className="text-slate-500 text-xs mt-1">Manage and monitor all registered patients.</p>
                </div>
                <button onClick={openCreate} className="bg-blue-600 text-white px-3 py-1.5 rounded-lg hover:bg-blue-700 shadow-sm text-sm font-medium flex items-center gap-1.5 transition-colors">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
                  Add Patient
                </button>
              </div>

              {patients.length === 0 ? (
                <div className="bg-white border rounded-xl p-12 text-center shadow-sm flex-1 flex flex-col items-center justify-center">
                  <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4 text-slate-400">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8"><path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" /></svg>
                  </div>
                  <h3 className="text-lg font-bold text-slate-700 mb-1">No patients found</h3>
                  <p className="text-slate-500 mb-4">Click the button below to add a new patient to the system.</p>
                  <button onClick={openCreate} className="text-blue-600 font-medium hover:underline">Add New Patient</button>
                </div>
              ) : (
                <>
                  <div className="flex-1 min-h-0">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 h-full">
                      
                      {currentPatients.map(p => {
                        // 🟢 3. หน้าการ์ดรวม ปรับ Risk เป็นสีแดงล้วน
                        const myDevice = p.deviceId && devicesData[p.deviceId] ? devicesData[p.deviceId] : null;
                        const isConnected = myDevice?.status === "Connected";
                        const rawRisk = isConnected ? myDevice.risk_label : "No Data";
                        const displayRisk = (rawRisk === "High Risk" || rawRisk === "Risk") ? "Risk" : rawRisk;

                        let riskDot = "bg-slate-400";
                        let riskBg = "bg-slate-50 border-slate-200 text-slate-500";

                        if (displayRisk === 'Risk') {
                          riskDot = "bg-red-500 animate-pulse"; 
                          riskBg = "bg-red-50 border-red-100 text-red-700";
                        } else if (displayRisk === 'Normal') {
                          riskDot = "bg-green-500"; 
                          riskBg = "bg-green-50 border-green-100 text-green-700";
                        }

                        const connText = isConnected ? "Online" : p.deviceId ? "Offline" : "No Device";
                        const connDot = isConnected ? "bg-green-500" : "bg-slate-400";
                        const connBg = isConnected ? "bg-green-50 border-green-200 text-green-700" : "bg-slate-50 border-slate-200 text-slate-500";

                        return (
                          <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow flex flex-col items-center text-center relative h-full">
                            
                            <div className="flex w-full items-center justify-between mb-1">
                              <span className="text-slate-400 text-[10px] font-mono">{p.hn}</span>
                              <div className="flex items-center gap-1 text-[10px] font-medium text-slate-500">
                                <span>{p.age}y</span>
                                <span className="w-1 h-1 bg-slate-300 rounded-full"></span>
                                <span>{p.gender}</span>
                              </div>
                            </div>

                            <div className="w-14 h-14 rounded-full mb-2 overflow-hidden border-2 border-slate-100 bg-slate-50 flex items-center justify-center shadow-sm shrink-0">
                              {p.image ? (
                                <img src={p.image} className="w-full h-full object-cover" alt={p.name} />
                              ) : (
                                <span className="text-xl text-slate-400 font-bold">{p.name.charAt(0)}</span>
                              )}
                            </div>
                            
                            <h3 className="font-bold text-slate-800 text-sm mb-2 truncate w-full px-1">{p.name}</h3>

                            <div className="flex justify-center gap-2 mb-3 w-full shrink-0">
                               <div className={`flex items-center gap-1.5 px-2 py-0.5 rounded border ${riskBg}`}>
                                  <div className={`w-1.5 h-1.5 rounded-full ${riskDot}`}></div>
                                  <span className="text-[10px] font-medium">{displayRisk}</span>
                               </div>
                               <div className={`flex items-center gap-1.5 px-2 py-0.5 rounded border ${connBg}`}>
                                  <div className={`w-1.5 h-1.5 rounded-full ${connDot}`}></div>
                                  <span className="text-[10px] font-medium">{connText}</span>
                               </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2 w-full mt-auto shrink-0">
                              <button onClick={(e) => { e.stopPropagation(); openView(p); }} className="py-1.5 bg-slate-50 text-slate-600 border hover:bg-slate-100 rounded-lg text-xs font-semibold transition-colors w-full">Info</button>
                              <button onClick={() => handlePatientSelect(p.id)} className="py-1.5 bg-blue-600 text-white hover:bg-blue-700 rounded-lg text-xs font-semibold transition-colors shadow-sm w-full">Monitor</button>
                            </div>
                          </div>
                        );
                      })}

                      {Array.from({ length: emptySlotsCount }).map((_, idx) => (
                        <div key={`empty-${idx}`} className="border-2 border-dashed border-slate-200 rounded-xl p-4 flex flex-col items-center justify-center text-center relative h-full bg-slate-50/50 opacity-70">
                          <div className="w-14 h-14 rounded-full mb-3 bg-slate-100 flex items-center justify-center">
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-6 h-6 text-slate-300"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
                          </div>
                          <p className="text-slate-400 font-medium text-sm mb-2">Available Slot</p>
                          <div className="flex justify-center gap-2 mb-3 w-full shrink-0 opacity-40">
                             <div className="w-16 h-[22px] rounded border border-slate-200 bg-slate-100"></div>
                             <div className="w-16 h-[22px] rounded border border-slate-200 bg-slate-100"></div>
                          </div>
                          <div className="w-full mt-auto">
                            <button onClick={openCreate} className="py-1.5 w-full text-xs text-blue-500 font-medium hover:underline">Add New Patient</button>
                          </div>
                        </div>
                      ))}

                    </div>
                  </div>

                  {totalPages > 1 && (
                    <div className="shrink-0 pt-3 pb-1 flex justify-center items-center gap-3 border-t border-slate-200 mt-2 relative z-10 bg-slate-50">
                      <button onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))} disabled={currentPage === 1} className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm">Previous</button>
                      <div className="flex items-center gap-1.5">
                        {Array.from({ length: totalPages }).map((_, idx) => {
                          const pageNumber = idx + 1;
                          return (
                            <button key={pageNumber} onClick={() => setCurrentPage(pageNumber)} className={`w-8 h-8 flex items-center justify-center rounded-lg text-xs font-bold transition-all shadow-sm ${currentPage === pageNumber ? 'bg-blue-600 text-white border border-blue-600' : 'bg-white text-slate-600 border border-slate-300 hover:bg-slate-100'}`}>
                              {pageNumber}
                            </button>
                          );
                        })}
                      </div>
                      <button onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))} disabled={currentPage === totalPages} className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm">Next</button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {viewMode === 'detail' && sel && (
            <div className="flex flex-col gap-4 h-full overflow-y-auto pr-2">
              <div className="flex justify-between items-center mb-2 shrink-0">
                <button onClick={handleGoHome} className="text-slate-500 hover:text-slate-800 text-sm font-medium flex items-center gap-1">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4"><path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" /></svg>
                  Back to List
                </button>
                <div className="text-xs font-medium text-slate-400 bg-white px-3 py-1 rounded-full border shadow-sm">
                  Device: {sel.deviceId === 'OSC_DEVICE' ? 'EmotiBit (OSC)' : sel.deviceId === 'UDP_DEVICE' ? 'Custom IoT (UDP)' : 'None'}
                </div>
              </div>

              <div className="grid grid-cols-12 gap-4 h-[220px] shrink-0">
                <div className="col-span-8 bg-white p-5 rounded-xl shadow-sm border relative flex flex-col justify-between">
                  <div>
                    <h1 className="text-xl font-bold text-slate-800">{sel.name}</h1>
                    <div className="flex flex-wrap gap-x-6 gap-y-2 mt-2 text-sm text-slate-600">
                      <span> Age: {sel.age}</span>
                      <span> Gender: {sel.gender}</span>
                      <span> Height: {sel.height || '-'} cm</span>
                      <span> Weight: {sel.weight || '-'} kg</span>
                      <span className="font-medium text-slate-700"> BMI: {calculateBMI(sel.weight, sel.height)}</span>
                      <span className="text-slate-400 ml-2">{sel.hn}</span>
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded border border-slate-200 h-20 overflow-y-auto">
                    <span className="font-semibold text-slate-700 block text-xs mb-1"> Medical History:</span>
                    <p className="text-slate-600 text-xs whitespace-pre-wrap">{sel.treatmentHistory}</p>
                  </div>
                </div>
                
                {/* 🟢 4. แผงควบคุม AI เปลี่ยนสีแดงทั้งหมดเมื่อเจอ Risk */}
                <div className="col-span-4 h-full">
                  <div className={`h-full p-5 rounded-xl border shadow-sm transition-all duration-300 flex flex-col justify-center ${currentRisk === 'Risk' ? 'bg-red-50 border-red-100' : 'bg-green-50 border-green-100'}`}>
                    <div className="flex items-center gap-2 mb-2 opacity-70">
                      <span className={`text-xs font-bold uppercase tracking-wider ${currentRisk === 'Risk' ? 'text-red-800' : 'text-green-800'}`}>AI Risk Assessment</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className={`p-2.5 rounded-full shrink-0 ${currentRisk === 'Risk' ? 'bg-red-100 text-red-600 animate-pulse' : 'bg-green-100 text-green-600'}`}>
                        {currentRisk === 'Risk' ? (
                           <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-6 h-6"><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" /></svg>
                        ) : (
                           <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-6 h-6"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                        )}
                      </div>
                      <div>
                        <h2 className={`text-xl font-bold mb-0 leading-tight ${currentRisk === 'Risk' ? 'text-red-700' : 'text-green-700'}`}>
                          {currentRisk}
                        </h2>
                        <p className={`text-xs font-medium ${currentRisk === 'Risk' ? 'text-red-600' : 'text-green-600'}`}>
                           Impact: {currentSVM.toFixed(2)} G
                        </p>
                      </div>
                    </div>
                    <div className="mt-3">
                       <div className="flex justify-between text-xs font-medium text-slate-400 mb-1">
                         <span>AI Confidence</span>
                         <span>{aiConfidence}%</span>
                       </div>
                       <div className="h-1.5 bg-white/50 rounded-full overflow-hidden">
                         <div className={`h-full rounded-full transition-all duration-500 ${currentRisk === 'Risk' ? 'bg-red-500' : 'bg-green-500'}`} style={{ width: `${Math.min(parseFloat(aiConfidence), 100)}%` }}></div>
                       </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex-1 grid grid-cols-12 gap-4 min-h-0">
                <div className="col-span-8 flex flex-col gap-4 h-full">
                  <div className="flex-1 min-h-0"><SensorGraph title="Accelerometer" data={accData} color="#3b82f6" /></div>
                  <div className="flex-1 min-h-0"><SensorGraph title="Gyroscope" data={gyroData} color="#f97316" /></div>
                </div>
                <div className="col-span-4 h-full min-h-0"><EventLog events={events} /></div>
              </div>
            </div>
          )}
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white p-6 rounded-lg w-full max-w-md shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold">{isViewMode ? 'Patient Details' : (isEdit ? 'Edit Patient' : 'Add New Patient')}</h3>
              {isViewMode && (
                <button onClick={() => setIsViewMode(false)} className="text-blue-600 hover:text-blue-800 text-sm font-medium flex items-center gap-1">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4"><path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z" /></svg> Edit Info
                </button>
              )}
            </div>

            <div className="space-y-4">
              <div className="flex justify-center mb-4">
                {form.image ? <img src={form.image} alt="Patient" className="w-24 h-24 rounded-full object-cover border shadow-sm" /> : <div className="w-24 h-24 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 border text-sm">No Image</div>}
              </div>

              {!isViewMode && (
                <div className="flex justify-center">
                  <label className="cursor-pointer bg-slate-100 px-3 py-1.5 rounded text-xs font-medium text-slate-600 hover:bg-slate-200 transition-colors">
                    Change Photo <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                  </label>
                </div>
              )}

              {isViewMode ? (
                <div className="space-y-2 text-sm text-slate-700 bg-slate-50 p-4 rounded-lg border border-slate-100">
                  <p><span className="font-semibold w-20 inline-block text-slate-500">Name:</span> {form.name}</p>
                  <p><span className="font-semibold w-20 inline-block text-slate-500">Age:</span> {form.age}</p>
                  <p><span className="font-semibold w-20 inline-block text-slate-500">Gender:</span> {form.gender}</p>
                  <p><span className="font-semibold w-20 inline-block text-slate-500">Height:</span> {form.height} cm</p>
                  <p><span className="font-semibold w-20 inline-block text-slate-500">Weight:</span> {form.weight} kg</p>
                  
                  <div className="pt-3 border-t border-slate-200 mt-3">
                    <span className="font-semibold block mb-1.5 text-slate-500">Device Type:</span>
                    <span className="bg-white px-2 py-1 rounded border text-xs font-medium text-blue-600">
                      {form.deviceId === 'OSC_DEVICE' ? 'EmotiBit (OSC)' : form.deviceId === 'UDP_DEVICE' ? 'Custom IoT (UDP)' : 'None'}
                    </span>
                  </div>

                  <div className="pt-3 border-t border-slate-200 mt-3">
                    <span className="font-semibold block mb-1.5 text-slate-500">Medical History:</span>
                    <p className="text-slate-700 bg-white p-2.5 rounded border border-slate-200 text-xs leading-relaxed">{form.treatmentHistory || "No history"}</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <input className="w-full border p-2.5 rounded-lg text-sm bg-slate-50 focus:bg-white transition-colors" placeholder="Full Name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
                  <div className="flex gap-3">
                    <input className="w-1/3 border p-2.5 rounded-lg text-sm bg-slate-50 focus:bg-white transition-colors" placeholder="Age" type="number" value={form.age} onChange={e => setForm({ ...form, age: e.target.value })} />
                    <select className="w-2/3 border p-2.5 rounded-lg text-sm bg-slate-50 focus:bg-white transition-colors" value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })}>
                      <option value="Male">Male</option><option value="Female">Female</option>
                    </select>
                  </div>
                  <div className="flex gap-3">
                    <input className="w-1/2 border p-2.5 rounded-lg text-sm bg-slate-50 focus:bg-white transition-colors" placeholder="Height (cm)" type="number" value={form.height} onChange={e => setForm({ ...form, height: e.target.value })} />
                    <input className="w-1/2 border p-2.5 rounded-lg text-sm bg-slate-50 focus:bg-white transition-colors" placeholder="Weight (kg)" type="number" value={form.weight} onChange={e => setForm({ ...form, weight: e.target.value })} />
                  </div>
                  
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-semibold text-slate-500 px-1 mt-1">Assign Device to Patient</label>
                    <select 
                      className="w-full border border-blue-200 p-2.5 rounded-lg text-sm bg-blue-50 focus:bg-white transition-colors cursor-pointer" 
                      value={form.deviceId} 
                      onChange={e => setForm({ ...form, deviceId: e.target.value })}
                    >
                      <option value="">-- No Device Paired --</option>
                      <option value="OSC_DEVICE">🟢 EmotiBit (OSC Port 12345)</option>
                      <option value="UDP_DEVICE">🔵 Custom IoT (UDP Port 4444)</option>
                    </select>
                  </div>

                  <textarea className="w-full border p-2.5 rounded-lg text-sm h-20 bg-slate-50 focus:bg-white transition-colors resize-none mt-2" placeholder="Medical Condition..." value={form.treatmentHistory} onChange={e => setForm({ ...form, treatmentHistory: e.target.value })} />
                </div>
              )}
            </div>

            <div className="flex justify-between items-center mt-6 pt-4 border-t border-slate-100">
              <div>
                {!isViewMode && isEdit && <button onClick={() => handleDelete(form.id)} className="px-3 py-2 bg-red-50 text-red-600 hover:bg-red-100 rounded-lg text-sm font-medium transition-colors">Delete Patient</button>}
              </div>
              <div className="flex gap-2">
                <button onClick={() => { if (!isViewMode && isEdit) setIsViewMode(true); else setShowModal(false); }} className="px-4 py-2 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg text-sm font-medium transition-colors">{isViewMode ? 'Close' : 'Cancel'}</button>
                {!isViewMode && <button onClick={handleSave} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 shadow-sm text-sm font-medium transition-colors">{isEdit ? 'Save Changes' : 'Create Patient'}</button>}
              </div>
            </div>
          </div>
        </div>
      )}
      {showProfileModal && <ProfileSettingsModal token={token} onClose={() => setShowProfileModal(false)} />}
    </div>
  );
};