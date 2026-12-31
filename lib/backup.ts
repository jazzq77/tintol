// 백업 파일 내보내기·가져오기 — 기기 파일/공유 시트 연결 (안드로이드·iOS)
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { BackupData, parseBackup, serializeBackup } from './backup-format';
import { pad2, todayISO } from './date';

function fileName(): string {
  const d = new Date();
  return `tintol-backup-${todayISO()}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}.json`;
}

// 공유 시트로 보내기 (드라이브·메일·메신저 등)
export async function shareBackup(data: BackupData): Promise<void> {
  const file = new File(Paths.cache, fileName());
  await file.write(serializeBackup(data, new Date().toISOString()));
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: '틴톨 백업' });
}

// 사용자가 고른 폴더에 저장. 취소하면 null
export async function saveBackupToFolder(data: BackupData): Promise<string | null> {
  let dir: Directory;
  try {
    dir = await Directory.pickDirectoryAsync();
  } catch (e) {
    if (e instanceof Error && /cancel/i.test(e.message)) return null; // 사용자가 폴더 선택을 취소
    throw new Error('이 폰에서 폴더 선택 창을 열지 못했어요. ‘백업 파일 보내기’를 이용해 주세요.');
  }
  const name = fileName();
  const file = dir.createFile(name, 'application/json');
  await file.write(serializeBackup(data, new Date().toISOString()));
  return name;
}

// 백업 파일 선택 후 읽기. 취소하면 null
export async function pickBackup(): Promise<BackupData | null> {
  const picked = await File.pickFileAsync({ mimeTypes: '*/*' }); // 메신저로 받은 파일은 형식이 json으로 안 잡히는 경우가 있음
  if (picked.canceled) return null;
  return parseBackup(await picked.result.text());
}
