import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Download, Calendar, FileText, Archive, Thermometer, Droplets } from 'lucide-react';
import { getRecords, getRecordsByMonth, generatePDF, generateSanificationPDF, generateMonthlyPDF, generateMonthlySanificationPDF, generateZipArchive } from '@/lib/haccpUtils';
import { HaccpRecord, CompanyInfo } from '@/types/haccp';

interface RecordsListProps {
  company: CompanyInfo;
}

function RecordsList({ company }: RecordsListProps) {
  const [records] = useState<HaccpRecord[]>(() => getRecords());
  
  // Group records by month
  const recordsByMonth = records.reduce((acc, record) => {
    const date = new Date(record.date);
    const monthKey = `${date.getFullYear()}-${(date.getMonth() + 1).toString().padStart(2, '0')}`;
    if (!acc[monthKey]) {
      acc[monthKey] = [];
    }
    acc[monthKey].push(record);
    return acc;
  }, {} as Record<string, HaccpRecord[]>);

  const downloadDailyTemperaturePDF = (record: HaccpRecord) => {
    const pdf = generatePDF(record, company);
    pdf.save(`HACCP_Temperature_${record.date}.pdf`);
  };

  const downloadDailySanificationPDF = (record: HaccpRecord) => {
    const pdf = generateSanificationPDF(record, company);
    pdf.save(`HACCP_Sanificazione_${record.date}.pdf`);
  };

  const downloadMonthlyTemperaturePDF = (year: number, month: number) => {
    const monthRecords = getRecordsByMonth(year, month);
    const pdf = generateMonthlyPDF(monthRecords, company, year, month);
    const monthName = new Date(year, month - 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
    pdf.save(`HACCP_Temperature_${monthName.replace(' ', '_')}.pdf`);
  };

  const downloadMonthlySanificationPDF = (year: number, month: number) => {
    const monthRecords = getRecordsByMonth(year, month);
    const pdf = generateMonthlySanificationPDF(monthRecords, company, year, month);
    const monthName = new Date(year, month - 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
    pdf.save(`HACCP_Sanificazione_${monthName.replace(' ', '_')}.pdf`);
  };

  const downloadAllRecords = async () => {
    if (records.length === 0) return;
    
    const zipBlob = await generateZipArchive(records, company);
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'HACCP_Registri_Completi.zip';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (records.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Archivio Registri
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground">Nessun registro trovato. Inizia compilando il primo registro giornaliero.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Archive className="h-5 w-5" />
            Download Completo
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Button onClick={downloadAllRecords} className="w-full">
            <Download className="h-4 w-4 mr-2" />
            Scarica Tutti i Registri (ZIP)
          </Button>
          <p className="text-sm text-muted-foreground mt-2">
            Include registri temperature e sanificazione per tutti i mesi
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calendar className="h-5 w-5" />
            Registri Mensili
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {Object.entries(recordsByMonth)
            .sort(([a], [b]) => b.localeCompare(a))
            .map(([monthKey, monthRecords]) => {
              const [year, month] = monthKey.split('-').map(Number);
              const monthName = new Date(year, month - 1).toLocaleDateString('it-IT', { 
                month: 'long', 
                year: 'numeric' 
              });
              
              return (
                <div key={monthKey} className="border rounded-lg p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold capitalize">{monthName}</h3>
                    <Badge variant="secondary">{monthRecords.length} registri</Badge>
                  </div>
                  
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => downloadMonthlyTemperaturePDF(year, month)}
                      className="flex items-center gap-2"
                    >
                      <Thermometer className="h-4 w-4" />
                      Registro Temperature
                    </Button>
                    
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => downloadMonthlySanificationPDF(year, month)}
                      className="flex items-center gap-2"
                    >
                      <Droplets className="h-4 w-4" />
                      Registro Sanificazione
                    </Button>
                  </div>
                </div>
              );
            })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Registri Giornalieri
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {records
              .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
              .map((record) => (
                <div key={record.id} className="border rounded-lg p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h3 className="font-semibold">
                        {new Date(record.date).toLocaleDateString('it-IT', {
                          weekday: 'long',
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric'
                        })}
                      </h3>
                      <div className="flex gap-4 text-sm text-muted-foreground mt-1">
                        <span>C1: {record.temperatures.freezer}°C</span>
                        <span>F1: {record.temperatures.fridge1}°C</span>
                        <span>F2: {record.temperatures.fridge2}°C</span>
                      </div>
                    </div>
                    <Badge variant={record.signature ? 'default' : 'secondary'}>
                      {record.signature ? 'Firmato' : 'Non firmato'}
                    </Badge>
                  </div>
                  
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => downloadDailyTemperaturePDF(record)}
                      className="flex items-center gap-2"
                    >
                      <Thermometer className="h-4 w-4" />
                      PDF Temperature
                    </Button>
                    
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => downloadDailySanificationPDF(record)}
                      className="flex items-center gap-2"
                    >
                      <Droplets className="h-4 w-4" />
                      PDF Sanificazione
                    </Button>
                  </div>
                  
                  {record.notes && (
                    <div className="mt-3 p-2 bg-muted rounded text-sm">
                      <strong>Note:</strong> {record.notes}
                    </div>
                  )}
                </div>
              ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export { RecordsList };
export default RecordsList;