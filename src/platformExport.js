import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import * as XLSX from 'xlsx';

export async function saveExcelWorkbook(workbook, fileName) {
  if (Capacitor.isNativePlatform()) {
    const base64 = XLSX.write(workbook, { bookType: 'xlsx', type: 'base64', compression: true });
    const saved = await Filesystem.writeFile({
      path: fileName,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    });
    await Share.share({
      title: fileName,
      text: 'ملف Excel من تطبيق الحسن',
      url: saved.uri,
      dialogTitle: 'حفظ أو مشاركة ملف Excel',
    });
    return;
  }
  XLSX.writeFile(workbook, fileName, { compression: true });
}
