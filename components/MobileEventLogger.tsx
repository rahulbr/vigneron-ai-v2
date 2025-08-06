import React, { useState, useEffect, useRef } from 'react';
import { Camera, MapPin, Wifi, WifiOff, Save, Upload, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';

// Mock offline manager - replace with actual import
const offlineManager = {
  saveEvent: async (event) => {
    console.log('Saving event:', event);
    return 'mock-event-id';
  },
  saveAttachment: async (eventId, file) => {
    console.log('Saving attachment:', eventId, file);
    return 'mock-attachment-id';
  },
  getSyncStatus: async () => ({
    pending: 2,
    synced: 10,
    conflicts: 0,
    errors: 0
  }),
  syncPendingEvents: async () => {
    console.log('Syncing events...');
  }
};

// Event type definitions
const EVENT_TYPES = {
  spray: {
    id: 'spray-1',
    name: 'Spray Application',
    icon: '💧',
    color: 'bg-green-500',
    fields: [
      { name: 'product', label: 'Product', type: 'text', required: true },
      { name: 'rate', label: 'Rate', type: 'number', required: true },
      { name: 'rate_unit', label: 'Unit', type: 'select', options: ['L/ha', 'kg/ha', 'mL/L'], required: true },
      { name: 'water_volume', label: 'Water Volume (L/ha)', type: 'number', required: true },
      { name: 'target', label: 'Target Pest/Disease', type: 'text' },
      { name: 'equipment', label: 'Equipment', type: 'text' }
    ]
  },
  observation: {
    id: 'obs-1', 
    name: 'Phenology Observation',
    icon: '👁️',
    color: 'bg-blue-500',
    fields: [
      { name: 'growth_stage', label: 'Growth Stage', type: 'select', 
        options: ['Bud break', 'Shoots 10cm', 'Pre-flowering', 'Flowering', 'Fruit set', 'Veraison', 'Harvest ready'], 
        required: true },
      { name: 'percentage', label: 'Percentage (%)', type: 'number', required: true },
      { name: 'notes', label: 'Notes', type: 'textarea' }
    ]
  },
  pruning: {
    id: 'prune-1',
    name: 'Pruning',
    icon: '✂️',
    color: 'bg-purple-500',
    fields: [
      { name: 'pruning_type', label: 'Type', type: 'select', options: ['Spur', 'Cane', 'Minimal'], required: true },
      { name: 'crew_size', label: 'Crew Size', type: 'number', required: true },
      { name: 'rows_completed', label: 'Rows Completed', type: 'number' }
    ]
  },
  harvest: {
    id: 'harvest-1',
    name: 'Harvest',
    icon: '🍇',
    color: 'bg-purple-600',
    fields: [
      { name: 'quantity', label: 'Quantity', type: 'number', required: true },
      { name: 'unit', label: 'Unit', type: 'select', options: ['kg', 'tons', 'bins'], required: true },
      { name: 'brix', label: 'Brix', type: 'number' },
      { name: 'ph', label: 'pH', type: 'number' },
      { name: 'ta', label: 'TA (g/L)', type: 'number' }
    ]
  }
};

// Mock data for demo
const MOCK_VINEYARDS = [
  { id: 'v1', name: 'North Block', organization_id: 'org1' },
  { id: 'v2', name: 'South Block', organization_id: 'org1' }
];

const MOCK_BLOCKS = [
  { id: 'b1', vineyard_id: 'v1', name: 'Block A', variety: 'Pinot Noir' },
  { id: 'b2', vineyard_id: 'v1', name: 'Block B', variety: 'Chardonnay' },
  { id: 'b3', vineyard_id: 'v2', name: 'Block C', variety: 'Merlot' }
];

export default function MobileEventLogger() {
  const [isOnline, setIsOnline] = useState(true); // Default to true, will update on mount
  const [selectedEventType, setSelectedEventType] = useState(null);
  const [formData, setFormData] = useState({});
  const [selectedVineyard, setSelectedVineyard] = useState('');
  const [selectedBlock, setSelectedBlock] = useState('');
  const [location, setLocation] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [isSaving, setIsSaving] = useState(false);
  const [syncStatus, setSyncStatus] = useState(null);
  const [showSuccess, setShowSuccess] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    // Set actual online status after mount
    setIsOnline(navigator.onLine);
    
    // Monitor online status
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    
    // Get initial sync status
    loadSyncStatus();
    
    // Get current location
    getCurrentLocation();
    
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const loadSyncStatus = async () => {
    const status = await offlineManager.getSyncStatus();
    setSyncStatus(status);
  };

  const getCurrentLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLocation({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            accuracy: position.coords.accuracy
          });
        },
        (error) => {
          console.error('Location error:', error);
        },
        { enableHighAccuracy: true, timeout: 5000 }
      );
    }
  };

  const handlePhotoCapture = (e) => {
    const files = Array.from(e.target.files);
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = (event) => {
        setPhotos(prev => [...prev, {
          file,
          preview: event.target.result,
          id: Date.now() + Math.random()
        }]);
      };
      reader.readAsDataURL(file);
    });
  };

  const handleFormChange = (fieldName, value) => {
    setFormData(prev => ({
      ...prev,
      [fieldName]: value
    }));
  };

  const handleSubmit = async () => {
    if (!selectedEventType || !selectedVineyard) {
      alert('Please select event type and vineyard');
      return;
    }

    setIsSaving(true);
    
    try {
      // Create event object
      const event = {
        organization_id: 'org1', // Would come from auth context
        vineyard_id: selectedVineyard,
        block_id: selectedBlock || null,
        event_type_id: EVENT_TYPES[selectedEventType].id,
        created_by: 'user1', // Would come from auth
        occurred_at: new Date().toISOString(),
        location: location,
        data: formData,
        notes: formData.notes || '',
        weather_data: null // Could fetch from weather API
      };

      // Save event offline
      const eventId = await offlineManager.saveEvent(event);
      
      // Save photos
      for (const photo of photos) {
        await offlineManager.saveAttachment(eventId, photo.file);
      }
      
      // Show success
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);
      
      // Reset form
      setFormData({});
      setPhotos([]);
      setSelectedEventType(null);
      
      // Refresh sync status
      loadSyncStatus();
      
      // Try to sync if online
      if (isOnline) {
        offlineManager.syncPendingEvents();
      }
    } catch (error) {
      console.error('Failed to save event:', error);
      alert('Failed to save event. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const renderEventTypeSelector = () => (
    <div className="grid grid-cols-2 gap-3 mb-6">
      {Object.entries(EVENT_TYPES).map(([key, type]) => (
        <button
          key={key}
          onClick={() => setSelectedEventType(key)}
          className={`p-4 rounded-lg border-2 transition-all ${
            selectedEventType === key 
              ? 'border-blue-500 bg-blue-50' 
              : 'border-gray-200 hover:border-gray-300'
          }`}
        >
          <div className="text-2xl mb-1">{type.icon}</div>
          <div className="text-sm font-medium">{type.name}</div>
        </button>
      ))}
    </div>
  );

  const renderForm = () => {
    if (!selectedEventType) return null;
    
    const eventType = EVENT_TYPES[selectedEventType];
    
    return (
      <div className="space-y-4">
        <h3 className="font-semibold text-lg flex items-center gap-2">
          <span>{eventType.icon}</span>
          {eventType.name}
        </h3>
        
        {eventType.fields.map(field => (
          <div key={field.name}>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {field.label} {field.required && <span className="text-red-500">*</span>}
            </label>
            
            {field.type === 'text' && (
              <input
                type="text"
                value={formData[field.name] || ''}
                onChange={(e) => handleFormChange(field.name, e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                required={field.required}
              />
            )}
            
            {field.type === 'number' && (
              <input
                type="number"
                value={formData[field.name] || ''}
                onChange={(e) => handleFormChange(field.name, e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                required={field.required}
              />
            )}
            
            {field.type === 'select' && (
              <select
                value={formData[field.name] || ''}
                onChange={(e) => handleFormChange(field.name, e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                required={field.required}
              >
                <option value="">Select...</option>
                {field.options.map(option => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            )}
            
            {field.type === 'textarea' && (
              <textarea
                value={formData[field.name] || ''}
                onChange={(e) => handleFormChange(field.name, e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                rows={3}
              />
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      {/* Header */}
      <div className="bg-white shadow-sm sticky top-0 z-10">
        <div className="px-4 py-3">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold">Vigneron.AI</h1>
            <div className="flex items-center gap-3">
              {isOnline ? (
                <div className="flex items-center text-green-600 text-sm">
                  <Wifi className="w-4 h-4 mr-1" />
                  Online
                </div>
              ) : (
                <div className="flex items-center text-orange-600 text-sm">
                  <WifiOff className="w-4 h-4 mr-1" />
                  Offline
                </div>
              )}
            </div>
          </div>
          
          {/* Sync Status Bar */}
          {syncStatus && (syncStatus.pending > 0 || syncStatus.errors > 0) && (
            <div className="mt-2 text-xs">
              <div className="flex items-center gap-2">
                {syncStatus.pending > 0 && (
                  <span className="text-orange-600">
                    {syncStatus.pending} pending
                  </span>
                )}
                {syncStatus.errors > 0 && (
                  <span className="text-red-600">
                    {syncStatus.errors} errors
                  </span>
                )}
                {syncStatus.synced > 0 && (
                  <span className="text-green-600">
                    {syncStatus.synced} synced
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="px-4 py-6 max-w-lg mx-auto">
        {/* Location Selectors */}
        <div className="bg-white rounded-lg p-4 mb-6 shadow-sm">
          <div className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Vineyard <span className="text-red-500">*</span>
              </label>
              <select
                value={selectedVineyard}
                onChange={(e) => {
                  setSelectedVineyard(e.target.value);
                  setSelectedBlock('');
                }}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Select vineyard...</option>
                {MOCK_VINEYARDS.map(v => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </select>
            </div>
            
            {selectedVineyard && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Block (optional)
                </label>
                <select
                  value={selectedBlock}
                  onChange={(e) => setSelectedBlock(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Select block...</option>
                  {MOCK_BLOCKS
                    .filter(b => b.vineyard_id === selectedVineyard)
                    .map(b => (
                      <option key={b.id} value={b.id}>
                        {b.name} - {b.variety}
                      </option>
                    ))}
                </select>
              </div>
            )}
            
            {/* GPS Location */}
            <div className="flex items-center justify-between text-sm">
              <div className="flex items-center text-gray-600">
                <MapPin className="w-4 h-4 mr-1" />
                {location ? (
                  <span>
                    {location.lat.toFixed(6)}, {location.lng.toFixed(6)}
                    {location.accuracy && ` (±${Math.round(location.accuracy)}m)`}
                  </span>
                ) : (
                  <span>Getting location...</span>
                )}
              </div>
              <button
                onClick={getCurrentLocation}
                className="text-blue-600 hover:text-blue-700"
              >
                Refresh
              </button>
            </div>
          </div>
        </div>

        {/* Event Type Selection */}
        <div className="bg-white rounded-lg p-4 mb-6 shadow-sm">
          <h2 className="text-lg font-semibold mb-3">Select Event Type</h2>
          {renderEventTypeSelector()}
        </div>

        {/* Event Form */}
        {selectedEventType && (
          <div className="bg-white rounded-lg p-4 mb-6 shadow-sm">
            {renderForm()}
          </div>
        )}

        {/* Photo Capture */}
        <div className="bg-white rounded-lg p-4 mb-6 shadow-sm">
          <h3 className="font-semibold mb-3">Photos</h3>
          
          <div className="grid grid-cols-3 gap-2 mb-3">
            {photos.map(photo => (
              <div key={photo.id} className="relative aspect-square">
                <img
                  src={photo.preview}
                  alt="Event photo"
                  className="w-full h-full object-cover rounded-lg"
                />
                <button
                  onClick={() => setPhotos(prev => prev.filter(p => p.id !== photo.id))}
                  className="absolute top-1 right-1 bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs"
                >
                  ×
                </button>
              </div>
            ))}
            
            <button
              onClick={() => fileInputRef.current?.click()}
              className="aspect-square border-2 border-dashed border-gray-300 rounded-lg flex flex-col items-center justify-center hover:border-gray-400 transition-colors"
            >
              <Camera className="w-6 h-6 text-gray-400 mb-1" />
              <span className="text-xs text-gray-500">Add Photo</span>
            </button>
          </div>
          
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            capture="environment"
            onChange={handlePhotoCapture}
            className="hidden"
          />
        </div>

        {/* Submit Button */}
        {selectedEventType && selectedVineyard && (
          <button
            onClick={handleSubmit}
            disabled={isSaving}
            className={`w-full py-4 rounded-lg font-semibold text-white transition-all ${
              isSaving 
                ? 'bg-gray-400 cursor-not-allowed' 
                : 'bg-blue-600 hover:bg-blue-700 active:scale-95'
            }`}
          >
            {isSaving ? (
              <span className="flex items-center justify-center">
                <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                Saving...
              </span>
            ) : (
              <span className="flex items-center justify-center">
                <Save className="w-5 h-5 mr-2" />
                Save Event {!isOnline && '(Offline)'}
              </span>
            )}
          </button>
        )}
      </div>

      {/* Success Toast */}
      {showSuccess && (
        <div className="fixed bottom-20 left-4 right-4 max-w-sm mx-auto">
          <div className="bg-green-600 text-white px-4 py-3 rounded-lg shadow-lg flex items-center">
            <CheckCircle className="w-5 h-5 mr-2 flex-shrink-0" />
            <span>Event saved successfully!</span>
          </div>
        </div>
      )}

      {/* Bottom Navigation (optional) */}
      <div className="fixed bottom-0 left-0 right-0 bg-white border-t">
        <div className="grid grid-cols-3 divide-x">
          <button className="py-3 text-center text-blue-600">
            <Save className="w-5 h-5 mx-auto mb-1" />
            <span className="text-xs">Log Event</span>
          </button>
          <button className="py-3 text-center text-gray-600">
            <MapPin className="w-5 h-5 mx-auto mb-1" />
            <span className="text-xs">Map View</span>
          </button>
          <button 
            onClick={() => {
              if (isOnline) {
                offlineManager.syncPendingEvents();
                loadSyncStatus();
              }
            }}
            className="py-3 text-center text-gray-600"
          >
            <Upload className="w-5 h-5 mx-auto mb-1" />
            <span className="text-xs">Sync</span>
          </button>
        </div>
      </div>
    </div>
  );
}