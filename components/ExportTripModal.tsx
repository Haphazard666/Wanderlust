
import React, { useState, useRef } from 'react';
import { motion } from 'framer-motion';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { Trip } from '../types';
import { PlaceImage } from './PlaceImage';

// Access Leaflet globally
declare const L: any;

const DAY_COLORS = [
  '#f59e0b', // Amber
  '#10b981', // Emerald
  '#3b82f6', // Blue
  '#ef4444', // Red
  '#8b5cf6', // Violet
  '#ec4899', // Pink
  '#06b6d4', // Cyan
];

interface ExportTripModalProps {
  isOpen: boolean;
  onClose: () => void;
  trip: Trip;
}

const ExportTripModal: React.FC<ExportTripModalProps> = ({ isOpen, onClose, trip }) => {
  const [sections, setSections] = useState({
    summary: true,
    itinerary: true,
    expenses: true,
    mapData: true,
  });
  const [selectedDays, setSelectedDays] = useState<number[]>(trip.itinerary.map(d => d.day));
  const [isGenerating, setIsGenerating] = useState(false);
  const [exportType, setExportType] = useState<'pdf' | 'kml' | 'mymaps'>('pdf');

  // Contains the raw content elements to be paginated
  const sourceRef = useRef<HTMLDivElement>(null);
  
  // The fixed-size container where we assemble each page before capturing
  const pageStageRef = useRef<HTMLDivElement>(null);

  const renderMapForExport = async () => {
    if (typeof L === 'undefined') return;
    
    const mapTarget = document.getElementById('export-map-target');
    if (!mapTarget) return;

    // Clean up any existing map instance by clearing HTML (simplest way for a fresh render)
    mapTarget.innerHTML = "";
    
    const map = L.map(mapTarget, {
      zoomControl: false,
      attributionControl: false,
      fadeAnimation: false,
      zoomAnimation: false,
      preferCanvas: true
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      subdomains: 'abcd',
      maxZoom: 20
    }).addTo(map);

    const latlngs: [number, number][] = [];
    
    // Add Markers and Routes
    trip.itinerary.forEach((day, dIdx) => {
        const dayColor = DAY_COLORS[dIdx % DAY_COLORS.length];
        const dayCoords: [number, number][] = [];

        day.items.forEach((item, iIdx) => {
            if(item.coordinates) {
                const coord: [number, number] = [item.coordinates.lat, item.coordinates.lng];
                latlngs.push(coord);
                dayCoords.push(coord);
                
                // Custom colored marker
                const icon = L.divIcon({
                    className: '', // clear default class to use custom html style
                    html: `<div style="background-color: ${dayColor}; width: 24px; height: 24px; border: 2px solid white; border-radius: 8px; display: flex; align-items: center; justify-content: center; color: white; font-weight: 800; font-family: sans-serif; font-size: 10px; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">${dIdx + 1}.${iIdx + 1}</div>`,
                    iconSize: [24, 24],
                    iconAnchor: [12, 12]
                });
                
                L.marker(coord, { icon }).addTo(map);
            }
        });

        // Draw Route Polyline for the day
        if (dayCoords.length > 1) {
            L.polyline(dayCoords, {
                color: dayColor,
                weight: 3,
                opacity: 0.8,
                dashArray: '5, 5', // Dashed line to visually differentiate from roads
                lineCap: 'round',
                lineJoin: 'round'
            }).addTo(map);
        }
    });

    if (latlngs.length > 0) {
      map.fitBounds(latlngs, { padding: [50, 50] });
    } else {
      map.setView([0, 0], 2);
    }

    // Wait for tiles to load completely
    await new Promise(resolve => setTimeout(resolve, 2500));
    return map;
  };

  const generateKML = (daysToExport: number[]) => {
    const escapeXml = (unsafe: string) => {
      return unsafe.replace(/[<>&'"]/g, (c) => {
        switch (c) {
          case '<': return '&lt;';
          case '>': return '&gt;';
          case '&': return '&amp;';
          case '\'': return '&apos;';
          case '"': return '&quot;';
          default: return c;
        }
      });
    };

    const filteredItinerary = trip.itinerary.filter(d => daysToExport.includes(d.day));
    
    let kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXml(trip.name)}</name>
    <description>Trip to ${escapeXml(trip.destination)}</description>`;

    // Define Styles at Document level for better compatibility
    filteredItinerary.forEach((day, dIdx) => {
      const r = DAY_COLORS[dIdx % DAY_COLORS.length].substring(1, 3);
      const g = DAY_COLORS[dIdx % DAY_COLORS.length].substring(3, 5);
      const b = DAY_COLORS[dIdx % DAY_COLORS.length].substring(5, 7);
      const kmlColor = `ff${b}${g}${r}`;

      kml += `
    <Style id="day${day.day}Line">
      <LineStyle>
        <color>${kmlColor}</color>
        <width>4</width>
      </LineStyle>
    </Style>`;
    });

    filteredItinerary.forEach((day) => {
      kml += `
    <Folder>
      <name>Day ${day.day} - ${escapeXml(day.date)}</name>`;

      const coords: string[] = [];
      day.items.forEach((item) => {
        if (item.coordinates) {
          coords.push(`${item.coordinates.lng},${item.coordinates.lat},0`);
          kml += `
      <Placemark>
        <name>${escapeXml(item.title)}</name>
        <description><![CDATA[
          <p><b>Time:</b> ${item.time}</p>
          <p><b>Category:</b> ${item.category}</p>
          <p>${item.description}</p>
        ]]></description>
        <Point>
          <coordinates>${item.coordinates.lng},${item.coordinates.lat},0</coordinates>
        </Point>
      </Placemark>`;
        }
      });

      if (coords.length > 1) {
        kml += `
      <Placemark>
        <name>Day ${day.day} Route</name>
        <styleUrl>#day${day.day}Line</styleUrl>
        <LineString>
          <tessellate>1</tessellate>
          <coordinates>
            ${coords.join('\n            ')}
          </coordinates>
        </LineString>
      </Placemark>`;
      }

      kml += `
    </Folder>`;
    });

    kml += `
  </Document>
</kml>`;
    return kml;
  };

  const handleKMLExport = () => {
    const kml = generateKML(selectedDays);
    const blob = new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${trip.name.replace(/\s+/g, '_')}_Day_${selectedDays.join('_')}.kml`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onClose();
  };

  const handleMyMapsExport = () => {
    // My Maps doesn't have a direct API for creating maps from KML via URL easily without OAuth
    // But we can guide the user or provide a KML that they can upload.
    // For a "direct" feel, we'll provide the KML and open My Maps home.
    handleKMLExport();
    window.open('https://www.google.com/maps/d/', '_blank');
  };

  const handleExport = async () => {
    if (exportType === 'kml') {
      handleKMLExport();
      return;
    }
    if (exportType === 'mymaps') {
      handleMyMapsExport();
      return;
    }

    if (!sourceRef.current || !pageStageRef.current) return;
    
    setIsGenerating(true);

    try {
      // 1. Render Map if needed
      if (sections.mapData) {
        await renderMapForExport();
      }

      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = 210;
      const pdfHeight = 297;
      
      // Define page constraints in pixels (High DPI base for better quality)
      const PAGE_WIDTH = 800; // Fixed width for consistency
      const PAGE_HEIGHT = 1130; // Matches A4 Aspect Ratio roughly
      const MARGIN = 40; // Approx 10-12mm padding
      const CONTENT_HEIGHT = PAGE_HEIGHT - (MARGIN * 2);

      // Setup the Stage
      const stage = pageStageRef.current;
      stage.style.width = `${PAGE_WIDTH}px`;
      stage.style.height = `${PAGE_HEIGHT}px`;
      stage.style.padding = `${MARGIN}px`;
      stage.style.backgroundColor = '#ffffff';
      stage.style.position = 'fixed';
      stage.style.top = '0';
      stage.style.left = '-9999px'; // Off-screen but renderable
      stage.style.display = 'block';

      // Helper: Capture Stage to PDF
      const captureAndAddPage = async (pageNum: number) => {
        // Add Footer to Stage
        const footer = document.createElement('div');
        footer.className = 'absolute bottom-6 left-0 right-0 text-center text-[10px] text-slate-400 font-bold uppercase tracking-widest';
        footer.innerText = `Page ${pageNum} • ${trip.name} • Wandererlust AI`;
        stage.appendChild(footer);

        // Render Stage
        const canvas = await html2canvas(stage, {
          scale: 2, // 2x scale for Retina-like crispness
          useCORS: true,
          logging: false,
          backgroundColor: '#ffffff',
          allowTaint: true
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.95); // JPEG slightly smaller than PNG
        
        if (pageNum > 1) pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
        
        // Clear Stage for next page
        stage.innerHTML = '';
      };

      // --- Pagination Logic ---
      
      // Get all content chunks from source
      const contentNodes = Array.from(sourceRef.current.children) as HTMLElement[];
      let currentPage = 1;
      let currentHeight = 0;
      
      // Initial Stage Clear
      stage.innerHTML = '';

      for (const originalNode of contentNodes) {
        // Skip hidden nodes
        if (originalNode.style.display === 'none') continue;

        // Clone node to move to stage
        const node = originalNode.cloneNode(true) as HTMLElement;
        node.style.display = 'block'; // Ensure it's visible on stage
        
        // Append to measure
        stage.appendChild(node);
        
        // Calculate height
        const nodeHeight = node.offsetHeight + 
                           parseInt(window.getComputedStyle(node).marginTop || '0') + 
                           parseInt(window.getComputedStyle(node).marginBottom || '0');

        if (currentHeight + nodeHeight > CONTENT_HEIGHT) {
          // If node doesn't fit, remove it from this page
          stage.removeChild(node);
          
          // Capture the full page
          await captureAndAddPage(currentPage);
          currentPage++;

          // Reset trackers
          currentHeight = 0;
          
          // Add the node to the NEW page
          stage.appendChild(node);
          currentHeight += nodeHeight;
        } else {
          // Fits on current page
          currentHeight += nodeHeight;
        }
      }

      // Capture the final page if it has content
      if (stage.children.length > 0) {
        await captureAndAddPage(currentPage);
      }

      pdf.save(`${trip.name.replace(/\s+/g, '_')}_Itinerary.pdf`);
      onClose();

    } catch (error) {
      console.error("PDF Export Error", error);
      alert("Failed to generate PDF. Please try again.");
    } finally {
      setIsGenerating(false);
      // Clean up stage
      if (pageStageRef.current) pageStageRef.current.style.display = 'none';
    }
  };

  const toggleSection = (key: keyof typeof sections) => {
    setSections(prev => ({ ...prev, [key]: !prev[key] }));
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="bg-white rounded-[2.5rem] w-full max-w-lg shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="p-8 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center">
          <div>
            <h3 className="text-2xl font-black text-slate-800 tracking-tight">Export Itinerary</h3>
            <p className="text-sm font-medium text-slate-500">Choose your preferred export format</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-slate-200 text-slate-500 hover:bg-slate-300 flex items-center justify-center font-bold">×</button>
        </div>

        <div className="p-8 overflow-y-auto max-h-[60vh]">
          <div className="mb-8">
            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">Export Format</p>
            <div className="grid grid-cols-3 gap-3">
              {[
                { id: 'pdf', label: 'PDF Guide', icon: '📄' },
                { id: 'kml', label: 'KML File', icon: '🗺️' },
                { id: 'mymaps', label: 'My Maps', icon: '📍' }
              ].map(type => (
                <button
                  key={type.id}
                  onClick={() => setExportType(type.id as any)}
                  className={`flex flex-col items-center gap-2 p-4 rounded-2xl border-2 transition-all ${
                    exportType === type.id 
                    ? 'border-amber-500 bg-amber-50 text-amber-700' 
                    : 'border-slate-100 hover:border-slate-200 text-slate-500'
                  }`}
                >
                  <span className="text-2xl">{type.icon}</span>
                  <span className="text-[10px] font-black uppercase tracking-widest">{type.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mb-8">
            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">Select Days to Include</p>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setSelectedDays(trip.itinerary.map(d => d.day))}
                className="px-3 py-1.5 rounded-lg bg-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-200"
              >
                All Days
              </button>
              <button
                onClick={() => setSelectedDays([])}
                className="px-3 py-1.5 rounded-lg bg-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-200"
              >
                Clear
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2 mt-3">
              {trip.itinerary.map(day => (
                <button
                  key={day.day}
                  onClick={() => setSelectedDays(prev => 
                    prev.includes(day.day) ? prev.filter(d => d !== day.day) : [...prev, day.day]
                  )}
                  className={`py-2 rounded-xl border-2 font-black text-xs transition-all ${
                    selectedDays.includes(day.day)
                    ? 'border-amber-500 bg-amber-500 text-white'
                    : 'border-slate-100 text-slate-400 hover:border-slate-200'
                  }`}
                >
                  Day {day.day}
                </button>
              ))}
            </div>
          </div>

          {exportType === 'pdf' && (
            <div>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">PDF Sections</p>
              <div className="space-y-3">
                <label className="flex items-center gap-3 p-3 rounded-xl border border-slate-100 hover:bg-slate-50 cursor-pointer">
                  <input type="checkbox" checked={sections.summary} onChange={() => toggleSection('summary')} className="accent-amber-500 w-5 h-5" />
                  <span className="font-bold text-slate-700">Cover & Summary</span>
                </label>
                <label className="flex items-center gap-3 p-3 rounded-xl border border-slate-100 hover:bg-slate-50 cursor-pointer">
                  <input type="checkbox" checked={sections.itinerary} onChange={() => toggleSection('itinerary')} className="accent-amber-500 w-5 h-5" />
                  <span className="font-bold text-slate-700">Detailed Itinerary</span>
                </label>
                <label className="flex items-center gap-3 p-3 rounded-xl border border-slate-100 hover:bg-slate-50 cursor-pointer">
                  <input type="checkbox" checked={sections.expenses} onChange={() => toggleSection('expenses')} className="accent-amber-500 w-5 h-5" />
                  <span className="font-bold text-slate-700">Expense Report</span>
                </label>
                <label className="flex items-center gap-3 p-3 rounded-xl border border-slate-100 hover:bg-slate-50 cursor-pointer">
                  <input type="checkbox" checked={sections.mapData} onChange={() => toggleSection('mapData')} className="accent-amber-500 w-5 h-5" />
                  <span className="font-bold text-slate-700">Route Map & Locations</span>
                </label>
              </div>
            </div>
          )}

          {exportType === 'mymaps' && (
            <div className="p-4 bg-blue-50 rounded-2xl border border-blue-100">
              <p className="text-xs font-medium text-blue-700 leading-relaxed">
                <b>Note:</b> We will download a KML file and open Google My Maps. Once there, click <b>"+ Create a new map"</b>, then click <b>"Import"</b> on the new layer to upload your file.
              </p>
            </div>
          )}
        </div>

        <div className="p-6 border-t border-slate-100 bg-slate-50/50 flex gap-4">
          <button 
            onClick={onClose}
            className="px-6 py-3 rounded-xl font-bold text-slate-500 hover:bg-slate-100 transition-all"
          >
            Cancel
          </button>
          <button 
            onClick={handleExport}
            disabled={isGenerating || selectedDays.length === 0}
            className="flex-1 bg-slate-900 text-white py-3 rounded-xl font-black text-sm uppercase tracking-widest shadow-lg hover:bg-black transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {isGenerating ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                Generating...
              </>
            ) : (
              exportType === 'pdf' ? 'Download PDF' : 
              exportType === 'kml' ? 'Download KML' : 'Export to My Maps'
            )}
          </button>
        </div>
      </motion.div>

      {/* --- INVISIBLE STAGE FOR HTML2CANVAS --- */}
      <div ref={pageStageRef} className="bg-white hidden"></div>

      {/* --- SOURCE CONTENT (Hidden, used to populate stage) --- */}
      <div className="fixed top-0 left-0 w-[800px] opacity-0 pointer-events-none" style={{ zIndex: -1000 }}>
        <div ref={sourceRef} className="text-slate-800">
          
          {/* --- SECTION: SUMMARY --- */}
          {sections.summary && (
            <div className="mb-8 p-4">
              {trip.coverImageUrl && (
                <div className="w-full h-80 rounded-[2rem] overflow-hidden mb-8 shadow-sm border border-slate-100">
                    <img 
                     src={trip.coverImageUrl} 
                     className="w-full h-full object-cover" 
                     alt="Cover"
                     crossOrigin="anonymous" 
                     referrerPolicy="no-referrer"
                    />
                </div>
              )}
              <div className="text-center px-8">
                <h1 className="text-6xl font-black mb-4 tracking-tighter text-slate-900 leading-tight">{trip.name}</h1>
                <div className="inline-block bg-amber-50 px-8 py-3 rounded-2xl border border-amber-100 mb-8">
                  <p className="text-2xl font-bold text-amber-700">Trip to {trip.destination}</p>
                </div>
                
                <div className="grid grid-cols-3 gap-6 text-center">
                  <div className="bg-slate-50 p-6 rounded-3xl border border-slate-100">
                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Dates</p>
                      <p className="font-bold text-slate-800">
                        {new Date(trip.startDate).toLocaleDateString()} — {new Date(trip.endDate).toLocaleDateString()}
                      </p>
                  </div>
                  <div className="bg-slate-50 p-6 rounded-3xl border border-slate-100">
                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Pace</p>
                      <p className="font-bold text-slate-800 capitalize">{trip.pace}</p>
                  </div>
                  <div className="bg-slate-50 p-6 rounded-3xl border border-slate-100">
                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Budget</p>
                      <p className="font-bold text-slate-800 capitalize">{trip.budget}</p>
                  </div>
                </div>
              </div>
            </div>
          )}
          
          {/* --- SECTION: ITINERARY HEADER --- */}
          {sections.itinerary && (
             <div className="mb-6 mt-8 px-4">
                <h2 className="text-4xl font-black mb-2 border-l-[12px] border-amber-500 pl-6 text-slate-900">Itinerary</h2>
                <p className="text-slate-400 font-bold pl-9">Your day-by-day adventure plan</p>
             </div>
          )}

          {/* --- SECTION: DAYS (Iterated) --- */}
          {sections.itinerary && trip.itinerary.map(day => (
            <div key={day.day} className="mb-6 px-4">
              <div className="bg-white rounded-[2.5rem] p-8 border-2 border-slate-100 shadow-sm">
                 <div className="flex items-center gap-5 mb-8 border-b-2 border-slate-50 pb-6">
                    <div className="w-14 h-14 bg-slate-900 rounded-2xl flex items-center justify-center text-white text-2xl font-black">
                      {day.day}
                    </div>
                    <div>
                      <h3 className="text-2xl font-black text-slate-800">Day {day.day}</h3>
                      <p className="text-xs text-slate-500 uppercase font-black tracking-widest mt-1">{day.date}</p>
                    </div>
                 </div>

                 <div className="space-y-8">
                    {day.items.map(item => (
                       <div key={item.id} className="flex gap-6 relative">
                          <div className="flex flex-col items-center pt-1">
                             <span className="text-[10px] font-black text-slate-400 mb-2 w-12 text-right">{item.time}</span>
                             <div className="w-3 h-3 rounded-full bg-amber-400 ring-4 ring-white"></div>
                             <div className="w-0.5 flex-1 bg-slate-100 my-2"></div>
                          </div>
                          <div className="flex-1 bg-slate-50 p-5 rounded-2xl border border-slate-100">
                             <div className="flex justify-between items-start mb-2">
                               <h4 className="font-black text-lg text-slate-800">{item.title}</h4>
                               <span className="text-[10px] bg-white px-2 py-1 rounded border border-slate-100 font-bold uppercase tracking-widest text-slate-400">{item.category}</span>
                             </div>
                             <p className="text-xs font-bold text-amber-600 uppercase tracking-widest mb-3 flex items-center gap-1">
                               <span>📍</span> {item.location}
                             </p>
                             <p className="text-sm text-slate-600 leading-relaxed font-medium mb-4">
                               {item.description}
                             </p>
                             
                             {/* Item Specific Image */}
                             <div className="w-full h-40 rounded-xl overflow-hidden bg-slate-100 border border-slate-200/60 shadow-inner mb-3">
                               <PlaceImage 
                                 title={item.title}
                                 location={item.location}
                                 fallbackSrc={item.imageUrl}
                                 className="w-full h-full object-cover"
                               />
                             </div>

                             {item.costEstimate ? (
                               <div className="mt-3 pt-3 border-t border-slate-200/50 text-right">
                                 <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                   Est. Cost: ${item.costEstimate}
                                 </p>
                               </div>
                             ) : null}
                          </div>
                       </div>
                    ))}
                 </div>
              </div>
            </div>
          ))}

          {/* --- SECTION: MAP --- */}
          {sections.mapData && (
            <div className="mb-6 mt-12 px-4">
              <h2 className="text-4xl font-black mb-6 border-l-[12px] border-emerald-500 pl-6 text-slate-900">Route Map</h2>
              {/* Map Container - Must have explicit height for html2canvas capture */}
              <div className="bg-white p-2 rounded-[2.5rem] border border-slate-200 shadow-sm">
                 <div id="export-map-target" className="w-full h-[500px] rounded-[2rem] overflow-hidden bg-slate-100 z-10"></div>
              </div>
            </div>
          )}

          {/* --- SECTION: LOCATIONS LIST --- */}
          {sections.mapData && (
             <div className="mb-6 mt-12 px-4">
               <h2 className="text-4xl font-black mb-6 border-l-[12px] border-emerald-500 pl-6 text-slate-900">Locations</h2>
               
               {/* Refactored List Layout (Single Column, Wrapped Text) */}
               <div className="flex flex-col gap-4">
                 {trip.itinerary.flatMap(d => d.items).filter(i => i.coordinates).map((item, idx) => (
                   <div key={idx} className="bg-slate-50 p-6 rounded-2xl border border-slate-100 flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <h4 className="font-black text-slate-800 text-lg mb-1 break-words">{item.title}</h4>
                        <p className="text-sm text-slate-600 font-medium mb-3 break-words">{item.location}</p>
                        <div className="bg-white inline-flex px-3 py-1.5 rounded-lg border border-slate-200">
                          <p className="text-[10px] font-mono text-slate-500">
                            {item.coordinates?.lat.toFixed(6)}, {item.coordinates?.lng.toFixed(6)}
                          </p>
                        </div>
                      </div>
                      <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center font-bold text-xs shrink-0">
                        {idx + 1}
                      </div>
                   </div>
                 ))}
               </div>
             </div>
          )}

          {/* --- SECTION: EXPENSES --- */}
          {sections.expenses && trip.expenses.length > 0 && (
            <div className="mb-6 mt-12 px-4">
              <h2 className="text-4xl font-black mb-6 border-l-[12px] border-blue-500 pl-6 text-slate-900">Expenses</h2>
              <div className="bg-white rounded-[2.5rem] p-8 border border-slate-200 shadow-sm">
                <table className="w-full text-left border-collapse">
                    <thead>
                    <tr className="border-b-2 border-slate-800">
                        <th className="py-4 text-xs font-black uppercase tracking-widest text-slate-400">Date</th>
                        <th className="py-4 text-xs font-black uppercase tracking-widest text-slate-400">Item</th>
                        <th className="py-4 text-xs font-black uppercase tracking-widest text-slate-400">Category</th>
                        <th className="py-4 text-xs font-black uppercase tracking-widest text-slate-400 text-right">Amount</th>
                    </tr>
                    </thead>
                    <tbody>
                    {trip.expenses.map(e => (
                        <tr key={e.id} className="border-b border-slate-100">
                          <td className="py-4 text-sm font-bold text-slate-500">{e.date}</td>
                          <td className="py-4 text-sm font-black text-slate-800">{e.title}</td>
                          <td className="py-4 text-sm font-medium text-slate-500">{e.category}</td>
                          <td className="py-4 text-sm font-black text-slate-800 text-right">${e.amount.toFixed(2)}</td>
                        </tr>
                    ))}
                    <tr className="bg-slate-50">
                        <td colSpan={3} className="py-6 pl-6 text-sm font-black uppercase tracking-widest text-slate-800">Total Expenditure</td>
                        <td className="py-6 text-xl font-black text-slate-900 text-right pr-4">
                        ${trip.expenses.reduce((sum, e) => sum + e.amount, 0).toFixed(2)}
                        </td>
                    </tr>
                    </tbody>
                </table>
              </div>
            </div>
          )}
          
        </div>
      </div>
    </div>
  );
};

export default ExportTripModal;
