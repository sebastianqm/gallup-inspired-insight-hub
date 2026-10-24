import { Unzip, UnzipInflate } from 'fflate';
import { validateArchivePath, checksum, assertNoSecrets } from './agent-management.rules';
import { z } from 'zod';
export const archiveManifestSchema=z.object({schemaVersion:z.literal(1),ownerId:z.string().uuid(),files:z.array(z.object({path:z.string(),bytes:z.number().int().nonnegative(),checksum:z.string().regex(/^[a-f0-9]{64}$/)})).max(30)}).passthrough();
export function unpackBounded(bytes:Uint8Array) {
 const limit=10*1024*1024; if(bytes.length>limit)throw new Error('Compressed package exceeds 10 MB.');
 const files:Record<string,Uint8Array>={};let count=0,total=0;
 const unzip=new Unzip(file=>{
  validateArchivePath(file.name);if(++count>30||files[file.name])throw new Error('Duplicate files or too many archive entries.');
  const chunks:Uint8Array[]=[];let length=0;
  file.ondata=(error,data,final)=>{if(error)throw error;total+=data.length;length+=data.length;if(total>limit){file.terminate();throw new Error('Decompressed package exceeds 10 MB.');}chunks.push(data);if(final){const content=new Uint8Array(length);let offset=0;for(const c of chunks){content.set(c,offset);offset+=c.length;}files[file.name]=content;}};
  file.start();
 });
 unzip.register(UnzipInflate);unzip.push(bytes,true);if(!count)throw new Error('Empty or invalid ZIP package.');return files;
}
export async function verifyArchiveFiles(files:Record<string,Uint8Array>,manifest: z.infer<typeof archiveManifestSchema>) {
 const allowed=new Set(['agent-export/manifest.json','agent-export/metadata/export-manifest.json',...manifest.files.map(f=>f.path)]);
 if(Object.keys(files).some(path=>!allowed.has(path)))throw new Error('Unlisted files in archive.');
 for(const f of manifest.files){validateArchivePath(f.path);const bytes=files[f.path];if(!bytes||bytes.length!==f.bytes||await checksum(bytes)!==f.checksum)throw new Error('Package checksum mismatch.');}
 for(const bytes of Object.values(files)){assertNoSecrets(new TextDecoder().decode(bytes));}
}
