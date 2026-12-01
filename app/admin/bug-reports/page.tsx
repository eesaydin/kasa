'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { AlertCircle, Bug, CheckCircle2, Clock, Loader2, MoreHorizontal } from 'lucide-react';
import { useBugReports } from '@/hooks/use-bug-reports';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from '@/components/ui/button';
import { format } from "date-fns";
import { tr } from "date-fns/locale";
import { Timestamp } from 'firebase/firestore';

export default function BugReportsPage() {
    const { reports, isLoading, updateStatus } = useBugReports();

    const activeReports = reports.filter(r => r.status === 'open' || r.status === 'investigating').length;
    const totalReports = reports.length;
    const resolvedReports = reports.filter(r => r.status === 'resolved').length;

    const formatDate = (date: any) => {
        if (!date) return '-';
        // Handle Firebase Timestamp
        const d = date instanceof Timestamp ? date.toDate() : new Date(date);
        return format(d, "d MMMM yyyy HH:mm", { locale: tr });
    };

    const getStatusBadge = (status: string) => {
        switch (status) {
            case 'open':
                return <Badge variant="destructive">Açık</Badge>;
            case 'investigating':
                return <Badge variant="secondary" className="bg-yellow-100 text-yellow-800 hover:bg-yellow-100">İnceleniyor</Badge>;
            case 'resolved':
                return <Badge variant="outline" className="bg-green-100 text-green-800 border-green-200">Çözüldü</Badge>;
            default:
                return <Badge variant="outline">{status}</Badge>;
        }
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center h-screen">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    return (
        <div className="container mx-auto py-6 space-y-6">
            <div className="py-6 space-y-2">
                <h1 className="text-3xl font-bold tracking-tight">Hata Bildirimleri</h1>
                <p className="text-muted-foreground text-lg">
                    Kullanıcılar tarafından bildirilen hataları ve sistem uyarılarını takip edin.
                </p>
            </div>

            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Aktif Hatalar</CardTitle>
                        <Bug className="h-4 w-4 text-destructive" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{activeReports}</div>
                        <p className="text-xs text-muted-foreground mt-1">
                            İncelenmeyi bekleyen bildirim sayısı.
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Toplam Bildirim</CardTitle>
                        <Clock className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{totalReports}</div>
                        <p className="text-xs text-muted-foreground mt-1">
                            Toplam yapılan tüm bildirimler.
                        </p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Çözülen Hatalar</CardTitle>
                        <CheckCircle2 className="h-4 w-4 text-green-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{resolvedReports}</div>
                        <p className="text-xs text-muted-foreground mt-1">
                            Başarıyla çözüme kavuşturulan bildirimler.
                        </p>
                    </CardContent>
                </Card>
            </div>

            <Card className="mt-8">
                <CardHeader>
                    <CardTitle>Son Bildirimler</CardTitle>
                    <CardDescription>
                        En son raporlanan sistem hataları ve kullanıcı geri bildirimleri.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    {reports.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-12 text-center">
                            <div className="bg-muted rounded-full p-4 mb-4">
                                <AlertCircle className="h-8 w-8 text-muted-foreground" />
                            </div>
                            <h3 className="text-lg font-semibold">Henüz bildirim bulunmuyor</h3>
                            <p className="text-muted-foreground max-w-sm mx-auto mt-2">
                                Sisteminiz şu an sorunsuz bir şekilde çalışıyor gibi görünüyor.
                            </p>
                        </div>
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Kod</TableHead>
                                    <TableHead>Durum</TableHead>
                                    <TableHead className="w-[400px]">Açıklama</TableHead>
                                    <TableHead>Kullanıcı</TableHead>
                                    <TableHead>Tarih</TableHead>
                                    <TableHead className="text-right">İşlemler</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {reports.map((report) => (
                                    <TableRow key={report.id}>
                                        <TableCell className="font-medium">{report.errorCode || report.id.substring(0, 8)}</TableCell>
                                        <TableCell>{getStatusBadge(report.status || 'open')}</TableCell>
                                        <TableCell className="truncate max-w-[400px]" title={report.description}>
                                            {report.description}
                                        </TableCell>
                                        <TableCell>{report.userId || 'Anonim'}</TableCell>
                                        <TableCell>{formatDate(report.timestamp)}</TableCell>
                                        <TableCell className="text-right">
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <Button variant="ghost" className="h-8 w-8 p-0">
                                                        <span className="sr-only">Menüyü aç</span>
                                                        <MoreHorizontal className="h-4 w-4" />
                                                    </Button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent align="end">
                                                    <DropdownMenuLabel>İşlemler</DropdownMenuLabel>
                                                    <DropdownMenuItem onClick={() => updateStatus(report.id, 'investigating')}>
                                                        İnceleniyor Olarak İşaretle
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem onClick={() => updateStatus(report.id, 'resolved')}>
                                                        Çözüldü Olarak İşaretle
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem onClick={() => updateStatus(report.id, 'open')}>
                                                        Tekrar Aç
                                                    </DropdownMenuItem>
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
