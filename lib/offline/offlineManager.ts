// lib/offline/offlineManager.ts
import Dexie, { Table } from 'dexie';
import { v4 as uuidv4 } from 'uuid';
import { supabase } from '../supabase';

// Types
export interface OfflineEvent {
  id: string;
  localId?: number;
  organization_id: string;
  vineyard_id: string;
  block_id?: string;
  event_type_id: string;
  created_by: string;
  occurred_at: string;
  location?: { lat: number; lng: number };
  data: Record<string, any>;
  attachments?: any[];
  notes?: string;
  weather_data?: any;
  sync_status: 'pending' | 'synced' | 'conflict' | 'error';
  client_id: string;
  version: number;
  created_at: string;
  updated_at: string;
  error_message?: string;
  retry_count?: number;
}

export interface OfflineAttachment {
  id: string;
  event_id: string;
  blob: Blob;
  file_name: string;
  file_type: string;
  thumbnail?: Blob;
  upload_status: 'pending' | 'uploading' | 'uploaded' | 'error';
}

export interface CachedEntity {
  id: string;
  data: any;
  entity_type: 'vineyard' | 'block' | 'event_type';
  last_synced: string;
}

// Offline Database
class VigneronOfflineDB extends Dexie {
  events!: Table<OfflineEvent>;
  attachments!: Table<OfflineAttachment>;
  cached!: Table<CachedEntity>;

  constructor() {
    super('VigneronOfflineDB');
    
    this.version(1).stores({
      events: '++localId, id, sync_status, vineyard_id, block_id, occurred_at, created_at',
      attachments: '++id, event_id, upload_status',
      cached: 'id, entity_type, last_synced'
    });
  }
}

// Singleton instance
const db = new VigneronOfflineDB();

// Offline Manager Class
export class OfflineEventManager {
  private db: VigneronOfflineDB;
  private syncInProgress: boolean = false;
  private syncInterval: NodeJS.Timeout | null = null;
  private deviceId: string;

  constructor() {
    this.db = db;
    
    // Only initialize on client side
    if (typeof window !== 'undefined') {
      this.deviceId = this.getOrCreateDeviceId();
      this.initializeSync();
      this.setupEventListeners();
    } else {
      this.deviceId = 'server-device';
    }
  }


// Device ID Management
private getOrCreateDeviceId(): string {
  // Check if we're in the browser
  if (typeof window === 'undefined') {
    return 'server-device'; // Temporary ID for SSR
  }
  
  let deviceId = localStorage.getItem('vigneron_device_id');
  if (!deviceId) {
    deviceId = `device_${uuidv4()}`;
    localStorage.setItem('vigneron_device_id', deviceId);
  }
  return deviceId;
}

  // Initialize sync mechanisms
  private initializeSync() {
    // Sync every 30 seconds when online
    this.syncInterval = setInterval(() => {
      if (navigator.onLine && !this.syncInProgress) {
        this.syncPendingEvents();
      }
    }, 30000);

    // Immediate sync when coming online
    window.addEventListener('online', () => {
      console.log('Connection restored - syncing...');
      this.syncPendingEvents();
    });
  }

  private setupEventListeners() {
    // Clean up on page unload
    window.addEventListener('beforeunload', () => {
      if (this.syncInterval) {
        clearInterval(this.syncInterval);
      }
    });
  }

  // Save Event Offline
  async saveEvent(eventData: Partial<OfflineEvent>): Promise<string> {
    const eventId = eventData.id || uuidv4();
    
    const event: OfflineEvent = {
      ...eventData,
      id: eventId,
      sync_status: navigator.onLine ? 'pending' : 'pending',
      client_id: this.deviceId,
      version: 1,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      retry_count: 0
    } as OfflineEvent;

    try {
      await this.db.events.add(event);
      
      // Try immediate sync if online
      if (navigator.onLine) {
        this.syncPendingEvents();
      }
      
      return eventId;
    } catch (error) {
      console.error('Failed to save event offline:', error);
      throw error;
    }
  }

  // Save Attachment
  async saveAttachment(
    eventId: string, 
    file: File, 
    generateThumbnail: boolean = true
  ): Promise<string> {
    const attachmentId = uuidv4();
    
    const attachment: OfflineAttachment = {
      id: attachmentId,
      event_id: eventId,
      blob: file,
      file_name: file.name,
      file_type: file.type,
      upload_status: 'pending'
    };

    // Generate thumbnail for images
    if (generateThumbnail && file.type.startsWith('image/')) {
      attachment.thumbnail = await this.generateThumbnail(file);
    }

    await this.db.attachments.add(attachment);
    return attachmentId;
  }

  // Generate image thumbnail
  private async generateThumbnail(file: File): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d')!;
          
          // Calculate thumbnail dimensions (max 200px)
          const maxSize = 200;
          let width = img.width;
          let height = img.height;
          
          if (width > height) {
            if (width > maxSize) {
              height *= maxSize / width;
              width = maxSize;
            }
          } else {
            if (height > maxSize) {
              width *= maxSize / height;
              height = maxSize;
            }
          }
          
          canvas.width = width;
          canvas.height = height;
          ctx.drawImage(img, 0, 0, width, height);
          
          canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error('Failed to generate thumbnail'));
          }, 'image/jpeg', 0.7);
        };
        img.src = e.target?.result as string;
      };
      reader.readAsDataURL(file);
    });
  }

  // Sync Pending Events
  async syncPendingEvents(): Promise<void> {
    if (this.syncInProgress || !navigator.onLine) return;
    
    this.syncInProgress = true;
    console.log('Starting sync...');

    try {
      // Get pending events
      const pendingEvents = await this.db.events
        .where('sync_status')
        .equals('pending')
        .or('sync_status')
        .equals('error')
        .toArray();

      console.log(`Found ${pendingEvents.length} events to sync`);

      for (const event of pendingEvents) {
        try {
          // Upload attachments first
          const attachments = await this.db.attachments
            .where('event_id')
            .equals(event.id)
            .and(a => a.upload_status !== 'uploaded')
            .toArray();

          const uploadedAttachments = [];
          
          for (const attachment of attachments) {
            const uploadedUrl = await this.uploadAttachment(attachment);
            if (uploadedUrl) {
              uploadedAttachments.push({
                url: uploadedUrl,
                file_name: attachment.file_name,
                file_type: attachment.file_type
              });
              
              // Mark attachment as uploaded
              await this.db.attachments.update(attachment.id!, {
                upload_status: 'uploaded'
              });
            }
          }

          // Prepare event data for Supabase
          const eventForUpload = {
            id: event.id,
            organization_id: event.organization_id,
            vineyard_id: event.vineyard_id,
            block_id: event.block_id,
            event_type_id: event.event_type_id,
            created_by: event.created_by,
            occurred_at: event.occurred_at,
            location: event.location ? 
              `POINT(${event.location.lng} ${event.location.lat})` : null,
            data: event.data,
            attachments: uploadedAttachments,
            notes: event.notes,
            weather_data: event.weather_data,
            client_id: event.client_id,
            version: event.version
          };

          // Upload to Supabase
          const { data, error } = await supabase
            .from('events')
            .upsert(eventForUpload)
            .select()
            .single();

          if (error) {
            throw error;
          }

          // Mark as synced
          await this.db.events.update(event.localId!, {
            sync_status: 'synced',
            updated_at: new Date().toISOString()
          });

          console.log(`Synced event ${event.id}`);
        } catch (error) {
          console.error(`Failed to sync event ${event.id}:`, error);
          
          // Update retry count and error message
          const retryCount = (event.retry_count || 0) + 1;
          await this.db.events.update(event.localId!, {
            sync_status: 'error',
            error_message: error instanceof Error ? error.message : 'Unknown error',
            retry_count: retryCount,
            updated_at: new Date().toISOString()
          });

          // If too many retries, mark as conflict
          if (retryCount >= 5) {
            await this.db.events.update(event.localId!, {
              sync_status: 'conflict'
            });
          }
        }
      }

      // Sync cached entities
      await this.syncCachedEntities();

    } catch (error) {
      console.error('Sync failed:', error);
    } finally {
      this.syncInProgress = false;
      console.log('Sync completed');
    }
  }

  // Upload attachment to Supabase Storage
  private async uploadAttachment(attachment: OfflineAttachment): Promise<string | null> {
    try {
      const fileName = `${attachment.event_id}/${attachment.id}_${attachment.file_name}`;
      
      const { data, error } = await supabase.storage
        .from('event-attachments')
        .upload(fileName, attachment.blob, {
          contentType: attachment.file_type,
          upsert: true
        });

      if (error) throw error;

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from('event-attachments')
        .getPublicUrl(fileName);

      return publicUrl;
    } catch (error) {
      console.error('Failed to upload attachment:', error);
      return null;
    }
  }

  // Cache Management
  async cacheEntity(entityType: string, id: string, data: any): Promise<void> {
    await this.db.cached.put({
      id: `${entityType}_${id}`,
      entity_type: entityType as any,
      data,
      last_synced: new Date().toISOString()
    });
  }

  async getCachedEntity(entityType: string, id: string): Promise<any | null> {
    const cached = await this.db.cached.get(`${entityType}_${id}`);
    return cached?.data || null;
  }

  async syncCachedEntities(): Promise<void> {
    if (!navigator.onLine) return;

    try {
      // Sync vineyards
      const { data: vineyards } = await supabase
        .from('vineyards')
        .select('*, blocks(*)');

      if (vineyards) {
        for (const vineyard of vineyards) {
          await this.cacheEntity('vineyard', vineyard.id, vineyard);
        }
      }

      // Sync event types
      const { data: eventTypes } = await supabase
        .from('event_types')
        .select('*')
        .eq('is_active', true);

      if (eventTypes) {
        for (const eventType of eventTypes) {
          await this.cacheEntity('event_type', eventType.id, eventType);
        }
      }
    } catch (error) {
      console.error('Failed to sync cached entities:', error);
    }
  }

  // Get Events (offline-first)
  async getEvents(filters?: {
    vineyard_id?: string;
    block_id?: string;
    start_date?: string;
    end_date?: string;
  }): Promise<OfflineEvent[]> {
    let query = this.db.events.toCollection();

    if (filters?.vineyard_id) {
      query = query.filter(e => e.vineyard_id === filters.vineyard_id);
    }

    if (filters?.block_id) {
      query = query.filter(e => e.block_id === filters.block_id);
    }

    if (filters?.start_date) {
      query = query.filter(e => e.occurred_at >= filters.start_date);
    }

    if (filters?.end_date) {
      query = query.filter(e => e.occurred_at <= filters.end_date);
    }

    return await query.sortBy('occurred_at');
  }

  // Get sync status
  async getSyncStatus(): Promise<{
    pending: number;
    synced: number;
    conflicts: number;
    errors: number;
  }> {
    const events = await this.db.events.toArray();
    
    return {
      pending: events.filter(e => e.sync_status === 'pending').length,
      synced: events.filter(e => e.sync_status === 'synced').length,
      conflicts: events.filter(e => e.sync_status === 'conflict').length,
      errors: events.filter(e => e.sync_status === 'error').length
    };
  }

  // Clear all offline data
  async clearOfflineData(): Promise<void> {
    await this.db.events.clear();
    await this.db.attachments.clear();
    await this.db.cached.clear();
  }

  // Export data for debugging
  async exportOfflineData(): Promise<any> {
    return {
      events: await this.db.events.toArray(),
      attachments: await this.db.attachments.toArray(),
      cached: await this.db.cached.toArray(),
      deviceId: this.deviceId,
      timestamp: new Date().toISOString()
    };
  }
}

// Singleton instance - only create on client side
let offlineManagerInstance: OfflineEventManager | null = null;

export const getOfflineManager = () => {
  if (typeof window !== 'undefined' && !offlineManagerInstance) {
    offlineManagerInstance = new OfflineEventManager();
  }
  return offlineManagerInstance;
};

// For backward compatibility and easier imports
export const offlineManager = typeof window !== 'undefined' ? new OfflineEventManager() : null;