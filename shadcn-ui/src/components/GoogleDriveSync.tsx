import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { 
  Cloud, 
  CloudOff, 
  Upload, 
  Download, 
  FolderOpen, 
  CheckCircle, 
  AlertCircle,
  Loader2
} from 'lucide-react';
import { googleDriveManager, DriveFile } from '@/lib/googleDrive';
import { 
  getRecords, 
  generateMonthlyPDF, 
  generateMonthlySanificationPDF,
  getRecordsByMonth 
} from '@/lib/haccpUtils';
import { CompanyInfo } from '@/types/haccp';
import { toast } from 'sonner';

interface GoogleDriveSyncProps {
  company: CompanyInfo;
}

export default function GoogleDriveSync({ company }: GoogleDriveSyncProps) {
  const [isConnected, setIsConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [driveFiles, setDriveFiles] = useState<DriveFile[]>([]);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'success' | 'error'>('idle');

  useEffect(() => {
    checkConnectionStatus();
  }, []);

  const checkConnectionStatus = async () => {
    try {
      await googleDriveManager.initialize();
      setIsConnected(googleDriveManager.isAuthenticated());
    } catch (error) {
      console.error('Failed to check Google Drive connection:', error);
    }
  };

  const handleConnect = async () => {
    setIsLoading(true);
    try {
      const success = await googleDriveManager.signIn();
      setIsConnected(success);
      if (success) {
        toast.success('Connesso a Google Drive con successo!');
        await loadDriveFiles();
      } else {
        toast.error('Connessione a Google Drive fallita');
      }
    } catch (error) {
      console.error('Google Drive connection error:', error);
      toast.error('Errore durante la connessione a Google Drive');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      await googleDriveManager.signOut();
      setIsConnected(false);
      setDriveFiles([]);
      toast.success('Disconnesso da Google Drive');
    } catch (error) {
      console.error('Google Drive disconnection error:', error);
      toast.error('Errore durante la disconnessione');
    }
  };

  const loadDriveFiles = async () => {
    if (!isConnected) return;

    try {
      const { rootId } = await googleDriveManager.getHaccpFolderStructure();
      const files = await googleDriveManager.listFiles(rootId);
      setDriveFiles(files);
    } catch (error) {
      console.error('Failed to load Drive files:', error);
      toast.error('Errore nel caricamento dei file da Google Drive');
    }
  };

  const uploadMonthlyRecords = async (year: number, month: number) => {
    if (!isConnected) {
      toast.error('Non connesso a Google Drive');
      return;
    }

    setSyncStatus('syncing');
    try {
      const records = getRecordsByMonth(year, month);
      if (records.length === 0) {
        toast.error('Nessun registro trovato per il mese selezionato');
        setSyncStatus('error');
        return;
      }

      // Get folder structure
      const { rootId } = await googleDriveManager.getHaccpFolderStructure();
      const monthFolderId = await googleDriveManager.findOrCreateMonthFolder(year, month, rootId);

      // Generate PDFs
      const tempPdf = generateMonthlyPDF(records, company, year, month);
      const sanitationPdf = generateMonthlySanificationPDF(records, company, year, month);

      const monthName = new Date(year, month - 1).toLocaleDateString('it-IT', { 
        month: 'long', 
        year: 'numeric' 
      });

      // Upload temperature PDF
      const tempBlob = tempPdf.output('blob');
      await googleDriveManager.uploadFile(
        `HACCP_Temperature_${monthName.replace(' ', '_')}.pdf`,
        tempBlob,
        monthFolderId
      );

      // Upload sanification PDF
      const sanitationBlob = sanitationPdf.output('blob');
      await googleDriveManager.uploadFile(
        `HACCP_Sanificazione_${monthName.replace(' ', '_')}.pdf`,
        sanitationBlob,
        monthFolderId
      );

      setSyncStatus('success');
      toast.success(`Registri di ${monthName} caricati su Google Drive!`);
      await loadDriveFiles();

    } catch (error) {
      console.error('Upload failed:', error);
      toast.error('Errore durante il caricamento su Google Drive');
      setSyncStatus('error');
    }
  };

  const uploadAllRecords = async () => {
    if (!isConnected) {
      toast.error('Non connesso a Google Drive');
      return;
    }

    setSyncStatus('syncing');
    try {
      const records = getRecords();
      if (records.length === 0) {
        toast.error('Nessun registro da caricare');
        setSyncStatus('error');
        return;
      }

      // Group records by month
      const recordsByMonth = records.reduce((acc, record) => {
        const date = new Date(record.date);
        const key = `${date.getFullYear()}-${date.getMonth() + 1}`;
        if (!acc[key]) acc[key] = [];
        acc[key].push(record);
        return acc;
      }, {} as Record<string, any[]>);

      let uploadCount = 0;
      const totalMonths = Object.keys(recordsByMonth).length;

      for (const [monthKey, monthRecords] of Object.entries(recordsByMonth)) {
        const [year, month] = monthKey.split('-').map(Number);
        await uploadMonthlyRecords(year, month);
        uploadCount++;
        
        // Update progress
        toast.info(`Caricamento in corso: ${uploadCount}/${totalMonths} mesi completati`);
      }

      setSyncStatus('success');
      toast.success(`Tutti i registri caricati su Google Drive! (${totalMonths} mesi)`);

    } catch (error) {
      console.error('Bulk upload failed:', error);
      toast.error('Errore durante il caricamento completo');
      setSyncStatus('error');
    }
  };

  const downloadFromDrive = async (fileId: string, fileName: string) => {
    try {
      const blob = await googleDriveManager.downloadFile(fileId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      toast.success(`${fileName} scaricato da Google Drive`);
    } catch (error) {
      console.error('Download failed:', error);
      toast.error('Errore durante il download da Google Drive');
    }
  };

  return (
    <div className="space-y-6">
      {/* Connection Status */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {isConnected ? <Cloud className="h-5 w-5 text-blue-500" /> : <CloudOff className="h-5 w-5 text-gray-400" />}
            Google Drive Integration
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Badge variant={isConnected ? 'default' : 'secondary'}>
                {isConnected ? 'Connesso' : 'Non connesso'}
              </Badge>
              {syncStatus === 'syncing' && (
                <div className="flex items-center gap-2 text-blue-600">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span className="text-sm">Sincronizzazione in corso...</span>
                </div>
              )}
              {syncStatus === 'success' && (
                <div className="flex items-center gap-2 text-green-600">
                  <CheckCircle className="h-4 w-4" />
                  <span className="text-sm">Sincronizzazione completata</span>
                </div>
              )}
              {syncStatus === 'error' && (
                <div className="flex items-center gap-2 text-red-600">
                  <AlertCircle className="h-4 w-4" />
                  <span className="text-sm">Errore di sincronizzazione</span>
                </div>
              )}
            </div>
            
            {isConnected ? (
              <Button variant="outline" onClick={handleDisconnect}>
                Disconnetti
              </Button>
            ) : (
              <Button onClick={handleConnect} disabled={isLoading}>
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Connessione...
                  </>
                ) : (
                  <>
                    <Cloud className="h-4 w-4 mr-2" />
                    Connetti a Google Drive
                  </>
                )}
              </Button>
            )}
          </div>

          {!isConnected && (
            <Alert>
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                Connettiti a Google Drive per sincronizzare automaticamente i tuoi registri HACCP nel cloud.
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Upload Actions */}
      {isConnected && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Upload className="h-5 w-5" />
              Carica su Google Drive
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Button 
                onClick={uploadAllRecords}
                disabled={syncStatus === 'syncing'}
                className="w-full"
              >
                <Upload className="h-4 w-4 mr-2" />
                Carica Tutti i Registri
              </Button>
              
              <Button 
                variant="outline"
                onClick={() => {
                  const now = new Date();
                  uploadMonthlyRecords(now.getFullYear(), now.getMonth() + 1);
                }}
                disabled={syncStatus === 'syncing'}
                className="w-full"
              >
                <Upload className="h-4 w-4 mr-2" />
                Carica Mese Corrente
              </Button>
            </div>
            
            <p className="text-sm text-muted-foreground">
              I registri verranno organizzati automaticamente in cartelle per mese e anno su Google Drive.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Drive Files */}
      {isConnected && driveFiles.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FolderOpen className="h-5 w-5" />
              File su Google Drive
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {driveFiles.map((file) => (
                <div key={file.id} className="flex items-center justify-between p-3 border rounded-lg">
                  <div>
                    <div className="font-medium">{file.name}</div>
                    <div className="text-sm text-muted-foreground">
                      Modificato: {new Date(file.modifiedTime).toLocaleDateString('it-IT')}
                      {file.size && ` • ${Math.round(parseInt(file.size) / 1024)} KB`}
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => downloadFromDrive(file.id, file.name)}
                  >
                    <Download className="h-4 w-4 mr-2" />
                    Scarica
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}