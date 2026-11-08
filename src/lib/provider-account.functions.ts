import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { providerAccountSchema } from './provider-account.rules';
import type { AuthContext } from './access.server';
async function guard(ctx:AuthContext) { const a=await import('./access.server');await a.requireDeveloper(ctx);await a.requireAccess(ctx,'module:agents'); }
export const saveProviderAccount=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(providerAccountSchema).handler(async({context,data})=>{await guard(context);return(await import('./provider-account.server')).saveProviderAccount(context.userId,data);});
export const setProviderAccountEnabled=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid(),enabled:z.boolean()})).handler(async({context,data})=>{await guard(context);return(await import('./provider-account.server')).setProviderAccountEnabled(context.userId,data.id,data.enabled);});export const deleteProviderAccount=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid()})).handler(async({context,data})=>{await guard(context);return(await import('./provider-account.server')).deleteProviderAccount(context.userId,data.id);});

export const setBuiltinConnectionEnabled=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({enabled:z.boolean()})).handler(async({context,data})=>{await guard(context);return(await import('./provider-account.server')).setBuiltinLovableEnabled(context.userId,data.enabled);});
export const testProviderAccount=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid()})).handler(async({context,data})=>{await guard(context);return(await import('./provider-account.server')).testProviderAccount(context.userId,data.id);});
