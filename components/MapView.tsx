import { useEffect, useRef } from 'react';

export default function MapView({ location, blocks, onLocationSelect }) {
  const mapRef = useRef(null);
  const googleMapRef = useRef(null);
  
  useEffect(() => {
    if (!window.google || !mapRef.current) return;
    
    googleMapRef.current = new google.maps.Map(mapRef.current, {
      center: location || { lat: 45.0, lng: -123.0 }, // Default to your area
      zoom: 16,
      mapTypeId: 'satellite', // Satellite view for vineyard
      disableDefaultUI: true,
      zoomControl: true,
      mapTypeControl: true
    });
    
    // Add current location marker
    if (location) {
      new google.maps.Marker({
        position: location,
        map: googleMapRef.current,
        title: 'Current Location',
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: '#4285F4',
          fillOpacity: 1,
          strokeColor: '#fff',
          strokeWeight: 2
        }
      });
    }
  }, [location]);
  
  return <div ref={mapRef} className="w-full h-64 rounded-lg" />;
}