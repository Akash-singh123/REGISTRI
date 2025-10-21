// Google Drive Integration for HACCP Records
export interface GoogleDriveConfig {
    clientId: string;
    apiKey: string;
    discoveryDoc: string;
    scopes: string;
  }
  
  export interface DriveFile {
    id: string;
    name: string;
    mimeType: string;
    createdTime: string;
    modifiedTime: string;
    size?: string;
  }
  
  export class GoogleDriveManager {
    private gapi: any;
    private isInitialized = false;
    private isSignedIn = false;
  
    private config: GoogleDriveConfig = {
      clientId: 'YOUR_CLIENT_ID.apps.googleusercontent.com', // Da sostituire con il tuo Client ID
      apiKey: 'YOUR_API_KEY', // Da sostituire con la tua API Key
      discoveryDoc: 'https://www.googleapis.com/discovery/v1/apis/drive/v3/rest',
      scopes: 'https://www.googleapis.com/auth/drive.file'
    };
  
    constructor() {
      this.loadGoogleAPI();
    }
  
    private async loadGoogleAPI(): Promise<void> {
      return new Promise((resolve, reject) => {
        if (typeof window === 'undefined') {
          reject(new Error('Google API can only be loaded in browser environment'));
          return;
        }
  
        // Load Google API script
        const script = document.createElement('script');
        script.src = 'https://apis.google.com/js/api.js';
        script.onload = () => {
          // Load Google Identity Services
          const gisScript = document.createElement('script');
          gisScript.src = 'https://accounts.google.com/gsi/client';
          gisScript.onload = () => resolve();
          gisScript.onerror = () => reject(new Error('Failed to load Google Identity Services'));
          document.head.appendChild(gisScript);
        };
        script.onerror = () => reject(new Error('Failed to load Google API'));
        document.head.appendChild(script);
      });
    }
  
    async initialize(): Promise<void> {
      if (this.isInitialized) return;
  
      try {
        await this.loadGoogleAPI();
        
        // Initialize Google API
        await new Promise<void>((resolve, reject) => {
          (window as any).gapi.load('client', {
            callback: resolve,
            onerror: reject
          });
        });
  
        await (window as any).gapi.client.init({
          apiKey: this.config.apiKey,
          discoveryDocs: [this.config.discoveryDoc],
        });
  
        this.gapi = (window as any).gapi;
        this.isInitialized = true;
      } catch (error) {
        console.error('Failed to initialize Google Drive API:', error);
        throw error;
      }
    }
  
    async signIn(): Promise<boolean> {
      if (!this.isInitialized) {
        await this.initialize();
      }
  
      return new Promise((resolve) => {
        const tokenClient = (window as any).google.accounts.oauth2.initTokenClient({
          client_id: this.config.clientId,
          scope: this.config.scopes,
          callback: (response: any) => {
            if (response.error) {
              console.error('Sign-in failed:', response.error);
              this.isSignedIn = false;
              resolve(false);
            } else {
              this.isSignedIn = true;
              resolve(true);
            }
          },
        });
  
        tokenClient.requestAccessToken();
      });
    }
  
    async signOut(): Promise<void> {
      if (this.isSignedIn) {
        const token = this.gapi.client.getToken();
        if (token) {
          (window as any).google.accounts.oauth2.revoke(token.access_token);
          this.gapi.client.setToken('');
        }
        this.isSignedIn = false;
      }
    }
  
    isAuthenticated(): boolean {
      return this.isSignedIn;
    }
  
    async createFolder(name: string, parentId?: string): Promise<string> {
      if (!this.isSignedIn) {
        throw new Error('Not authenticated with Google Drive');
      }
  
      const metadata = {
        name: name,
        mimeType: 'application/vnd.google-apps.folder',
        parents: parentId ? [parentId] : undefined
      };
  
      const response = await this.gapi.client.drive.files.create({
        resource: metadata
      });
  
      return response.result.id;
    }
  
    async uploadFile(
      fileName: string, 
      fileBlob: Blob, 
      parentFolderId?: string
    ): Promise<string> {
      if (!this.isSignedIn) {
        throw new Error('Not authenticated with Google Drive');
      }
  
      const metadata = {
        name: fileName,
        parents: parentFolderId ? [parentFolderId] : undefined
      };
  
      const form = new FormData();
      form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
      form.append('file', fileBlob);
  
      const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
        method: 'POST',
        headers: new Headers({
          'Authorization': `Bearer ${this.gapi.client.getToken().access_token}`
        }),
        body: form
      });
  
      const result = await response.json();
      return result.id;
    }
  
    async listFiles(folderId?: string): Promise<DriveFile[]> {
      if (!this.isSignedIn) {
        throw new Error('Not authenticated with Google Drive');
      }
  
      let query = "trashed=false";
      if (folderId) {
        query += ` and '${folderId}' in parents`;
      }
  
      const response = await this.gapi.client.drive.files.list({
        q: query,
        fields: 'files(id,name,mimeType,createdTime,modifiedTime,size)',
        orderBy: 'modifiedTime desc'
      });
  
      return response.result.files || [];
    }
  
    async downloadFile(fileId: string): Promise<Blob> {
      if (!this.isSignedIn) {
        throw new Error('Not authenticated with Google Drive');
      }
  
      const response = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
        headers: {
          'Authorization': `Bearer ${this.gapi.client.getToken().access_token}`
        }
      });
  
      return await response.blob();
    }
  
    async findOrCreateHaccpFolder(): Promise<string> {
      const files = await this.listFiles();
      const haccpFolder = files.find(file => 
        file.name === 'HACCP_Registri' && 
        file.mimeType === 'application/vnd.google-apps.folder'
      );
  
      if (haccpFolder) {
        return haccpFolder.id;
      }
  
      return await this.createFolder('HACCP_Registri');
    }
  
    async findOrCreateMonthFolder(year: number, month: number, parentFolderId: string): Promise<string> {
      const monthName = new Date(year, month - 1).toLocaleDateString('it-IT', { 
        month: 'long', 
        year: 'numeric' 
      });
  
      const files = await this.listFiles(parentFolderId);
      const monthFolder = files.find(file => 
        file.name === monthName && 
        file.mimeType === 'application/vnd.google-apps.folder'
      );
  
      if (monthFolder) {
        return monthFolder.id;
      }
  
      return await this.createFolder(monthName, parentFolderId);
    }
  
    // Utility method to get folder structure for HACCP records
    async getHaccpFolderStructure(): Promise<{ rootId: string; monthFolders: Record<string, string> }> {
      const rootId = await this.findOrCreateHaccpFolder();
      const monthFolders: Record<string, string> = {};
  
      // Get existing month folders
      const files = await this.listFiles(rootId);
      files.forEach(file => {
        if (file.mimeType === 'application/vnd.google-apps.folder') {
          monthFolders[file.name] = file.id;
        }
      });
  
      return { rootId, monthFolders };
    }
  }
  
  // Singleton instance
  export const googleDriveManager = new GoogleDriveManager();