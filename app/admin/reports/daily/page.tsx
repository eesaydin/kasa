"use client"

import { useState } from "react"
import { useDailyReport } from "@/hooks/use-daily-report"
import { format } from "date-fns"
import { tr } from "date-fns/locale"
import { Calendar as CalendarIcon, DollarSign, LayoutList, TrendingUp, Percent } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover"
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card"
import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@/components/ui/tabs"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"

function formatCurrency(amount: number) {
    return new Intl.NumberFormat("tr-TR", {
        style: "currency",
        currency: "TRY",
    }).format(amount)
}

function formatTime(date: Date | any) {
    if (!date) return "-"
    // Handle Firestore Timestamp
    const d = date.toDate ? date.toDate() : new Date(date)
    return format(d, "HH:mm", { locale: tr })
}

export default function DailyReportPage() {
    const [date, setDate] = useState<Date>(new Date())
    const { data, loading, error } = useDailyReport(date)

    return (
        <div className="flex-1 space-y-4 p-8 pt-6">
            <div className="flex items-center justify-between space-y-2">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight">Günlük Rapor</h2>
                    <p className="text-muted-foreground">
                        {format(date, "d MMMM yyyy, EEEE", { locale: tr })} tarihli detaylı rapor.
                    </p>
                </div>
                <div className="flex items-center space-x-2">
                    <Popover>
                        <PopoverTrigger asChild>
                            <Button
                                variant={"outline"}
                                className={cn(
                                    "w-[240px] justify-start text-left font-normal",
                                    !date && "text-muted-foreground"
                                )}
                            >
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {date ? format(date, "PPP", { locale: tr }) : <span>Tarih seçin</span>}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="end">
                            <Calendar
                                mode="single"
                                selected={date}
                                onSelect={(d) => d && setDate(d)}
                                initialFocus
                            />
                        </PopoverContent>
                    </Popover>
                </div>
            </div>

            {loading && <div className="py-10 text-center">Veriler yükleniyor...</div>}
            {error && <div className="py-10 text-center text-red-500">{error}</div>}

            {data && !loading && (
                <>
                    {/* Summary Cards */}
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                <CardTitle className="text-sm font-medium">
                                    Toplam Ciro
                                </CardTitle>
                                <DollarSign className="h-4 w-4 text-muted-foreground" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold">{formatCurrency(data.summary.totalRevenue)}</div>
                                <p className="text-xs text-muted-foreground">
                                    {data.summary.saleCount} satış işlemi
                                </p>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                <CardTitle className="text-sm font-medium">
                                    Net Kar
                                </CardTitle>
                                <TrendingUp className="h-4 w-4 text-muted-foreground" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold text-green-600">{formatCurrency(data.summary.totalProfit)}</div>
                                <p className="text-xs text-muted-foreground">
                                    Toplam Maliyet: {formatCurrency(data.summary.totalCost)}
                                </p>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                <CardTitle className="text-sm font-medium">
                                    Toplam İndirim
                                </CardTitle>
                                <Percent className="h-4 w-4 text-muted-foreground" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold text-red-500">{formatCurrency(data.summary.totalDiscount)}</div>
                                <p className="text-xs text-muted-foreground">
                                    Satışlardan yapılan indirimler
                                </p>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                <CardTitle className="text-sm font-medium">
                                    Giderler & Loglar
                                </CardTitle>
                                <LayoutList className="h-4 w-4 text-muted-foreground" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold">{formatCurrency(data.summary.expenseTotal)}</div>
                                <p className="text-xs text-muted-foreground">
                                    {data.summary.logCount} işlem logu kaydı
                                </p>
                            </CardContent>
                        </Card>
                    </div>

                    <Tabs defaultValue="sales" className="space-y-4">
                        <TabsList>
                            <TabsTrigger value="sales">Satışlar ({data.sales.length})</TabsTrigger>
                            <TabsTrigger value="products">Satılan Ürünler ({data.productSales.length})</TabsTrigger>
                            <TabsTrigger value="logs">İşlem Logları ({data.logs.length})</TabsTrigger>
                            <TabsTrigger value="expenses">Giderler ({data.expenses.length})</TabsTrigger>
                        </TabsList>

                        <TabsContent value="sales" className="space-y-4">
                            <Card>
                                <CardHeader>
                                    <CardTitle>Satış Listesi</CardTitle>
                                    <CardDescription>
                                        Seçili tarihteki tüm satış işlemleri.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Saat</TableHead>
                                                <TableHead>Müşteri</TableHead>
                                                <TableHead>Ödeme Tipi</TableHead>
                                                <TableHead>Kanal</TableHead>
                                                <TableHead className="text-right">Tutar</TableHead>
                                                <TableHead className="text-right">İndirim</TableHead>
                                                <TableHead className="text-center">Durum</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {data.sales.length === 0 && (
                                                <TableRow>
                                                    <TableCell colSpan={7} className="text-center py-4 text-muted-foreground">
                                                        Satış bulunamadı.
                                                    </TableCell>
                                                </TableRow>
                                            )}
                                            {data.sales.map((sale) => (
                                                <TableRow key={sale.id}>
                                                    <TableCell>{formatTime(sale.timestamp)}</TableCell>
                                                    <TableCell>{sale.customerName || "Misafir"}</TableCell>
                                                    <TableCell>
                                                        <Badge variant="outline" className="capitalize">
                                                            {sale.paymentType === 'credit' ? 'Veresiye' :
                                                                sale.paymentType === 'card' ? 'Kredi Kartı' :
                                                                    sale.paymentType === 'cash' ? 'Nakit' : sale.paymentType}
                                                        </Badge>
                                                    </TableCell>
                                                    <TableCell>
                                                        {sale.channel && (
                                                            <Badge variant="secondary" className="capitalize">{sale.channel}</Badge>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="text-right font-medium">
                                                        {formatCurrency(sale.totalAmount)}
                                                    </TableCell>
                                                    <TableCell className="text-right text-red-500">
                                                        {sale.discount ? formatCurrency(sale.discount) : "-"}
                                                    </TableCell>
                                                    <TableCell className="text-center">
                                                        {sale.refunded && <Badge variant="destructive">İade</Badge>}
                                                        {sale.status === 'completed' && !sale.refunded && <Badge variant="secondary" className="bg-green-100 text-green-800 hover:bg-green-200">Tamamlandı</Badge>}
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </CardContent>
                            </Card>
                        </TabsContent>

                        <TabsContent value="products" className="space-y-4">
                            <Card>
                                <CardHeader>
                                    <CardTitle>Ürün Bazlı Satışlar</CardTitle>
                                    <CardDescription>
                                        En çok satılan ürünlerin özeti.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Ürün Adı</TableHead>
                                                <TableHead className="text-center">Adet</TableHead>
                                                <TableHead className="text-right">Toplam Ciro</TableHead>
                                                <TableHead className="text-right">Maliyet</TableHead>
                                                <TableHead className="text-right">Kar</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {data.productSales.length === 0 && (
                                                <TableRow>
                                                    <TableCell colSpan={5} className="text-center py-4 text-muted-foreground">
                                                        Satılan ürün bulunamadı.
                                                    </TableCell>
                                                </TableRow>
                                            )}
                                            {data.productSales.map((item) => (
                                                <TableRow key={item.productId}>
                                                    <TableCell className="font-medium">{item.productName}</TableCell>
                                                    <TableCell className="text-center">{item.quantity}</TableCell>
                                                    <TableCell className="text-right">{formatCurrency(item.revenue)}</TableCell>
                                                    <TableCell className="text-right text-muted-foreground">{formatCurrency(item.cost)}</TableCell>
                                                    <TableCell className="text-right font-bold text-green-600">{formatCurrency(item.profit)}</TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </CardContent>
                            </Card>
                        </TabsContent>

                        <TabsContent value="logs" className="space-y-4">
                            <Card>
                                <CardHeader>
                                    <CardTitle>Sistem Logları</CardTitle>
                                    <CardDescription>
                                        Stok girişleri, silme işlemleri ve diğer aktiviteler.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Saat</TableHead>
                                                <TableHead>Kullanıcı</TableHead>
                                                <TableHead>İşlem Tipi</TableHead>
                                                <TableHead>Açıklama</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {data.logs.length === 0 && (
                                                <TableRow>
                                                    <TableCell colSpan={4} className="text-center py-4 text-muted-foreground">
                                                        Kayıt bulunamadı.
                                                    </TableCell>
                                                </TableRow>
                                            )}
                                            {data.logs.map((log) => (
                                                <TableRow key={log.id}>
                                                    <TableCell>{formatTime(log.timestamp)}</TableCell>
                                                    <TableCell>{log.userId || "Sistem"}</TableCell>
                                                    <TableCell>
                                                        <Badge variant="outline">{log.type}</Badge>
                                                    </TableCell>
                                                    <TableCell className="max-w-[400px] truncate" title={log.description}>
                                                        {log.description}
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </CardContent>
                            </Card>
                        </TabsContent>

                        <TabsContent value="expenses" className="space-y-4">
                            <Card>
                                <CardHeader>
                                    <CardTitle>Giderler</CardTitle>
                                    <CardDescription>
                                        Bu güne ait gider kayıtları.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Saat</TableHead>
                                                <TableHead>Kategori</TableHead>
                                                <TableHead>Açıklama</TableHead>
                                                <TableHead>Ödeme Yöntemi</TableHead>
                                                <TableHead className="text-right">Tutar</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {data.expenses.length === 0 && (
                                                <TableRow>
                                                    <TableCell colSpan={5} className="text-center py-4 text-muted-foreground">
                                                        Gider kaydı bulunamadı.
                                                    </TableCell>
                                                </TableRow>
                                            )}
                                            {data.expenses.map((expense) => (
                                                <TableRow key={expense.id}>
                                                    <TableCell>{formatTime(expense.timestamp)}</TableCell>
                                                    <TableCell className="capitalize">{expense.category}</TableCell>
                                                    <TableCell>{expense.description}</TableCell>
                                                    <TableCell className="capitalize">{expense.paymentSource === 'cash' ? 'Nakit' : 'Banka'}</TableCell>
                                                    <TableCell className="text-right font-medium">
                                                        {formatCurrency(expense.amount)}
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </CardContent>
                            </Card>
                        </TabsContent>
                    </Tabs>
                </>
            )}
        </div>
    )
}
