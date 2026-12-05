import { NextResponse } from 'next/server';
import { getCurrentSession } from '@/shared/auth';
import {
  STORE_ID,
  getUmagSessionToken,
  UMAG_API_VER,
  UMAG_CLIENT_VER,
  UMAG_REFERER,
} from '@/shared/api';
import type { UmagSuppliesListResponse, UmagSupplyDetails } from '../types';

const COMMON_HEADERS = {
  'content-type': 'application/json',
  'accept': 'application/json, text/plain, */*',
  'api-ver': UMAG_API_VER,
  'client-ver': UMAG_CLIENT_VER,
  'referer': UMAG_REFERER,
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36',
};

/**
 * GET /api/admin/supplies
 * Lists supplies with pagination and date filter
 */
export async function getSuppliesListHandler(request: Request) {
  try {
    const session = await getCurrentSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json(
        { error: 'Доступ запрещен. Только администратор имеет доступ к приемкам' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const first = searchParams.get('first') || '0';
    const pageSize = searchParams.get('pageSize') || '50';

    // Default to last 7 days if not provided
    const now = Date.now();
    const defaultFromTime = now - 7 * 24 * 60 * 60 * 1000;
    const fromTime = searchParams.get('fromTime') || String(defaultFromTime);
    const toTime = searchParams.get('toTime') || String(now);

    const targetUrl = `https://api.umag.kz/rest/cabinet/opr/supplies/all?first=${first}&pageSize=${pageSize}&fromTime=${fromTime}&toTime=${toTime}&storeId=${STORE_ID}`;

    const doFetch = async (token: string) => {
      return await fetch(targetUrl, {
        method: 'GET',
        headers: {
          ...COMMON_HEADERS,
          authorization: token,
        },
      });
    };

    let token = await getUmagSessionToken();
    let response = await doFetch(token);

    if (response.status === 401 || response.status === 403) {
      token = await getUmagSessionToken(true);
      response = await doFetch(token);
    }

    if (!response.ok) {
      const errText = await response.text();
      return NextResponse.json(
        { error: `Ошибка Umag API (${response.status}): ${errText}` },
        { status: response.status }
      );
    }

    const data: UmagSuppliesListResponse = await response.json();
    return NextResponse.json(data);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Неизвестная ошибка';
    return NextResponse.json(
      { error: `Внутренняя ошибка сервера: ${msg}` },
      { status: 500 }
    );
  }
}

/**
 * GET /api/admin/supplies/[id]
 * Retrieves single supply details including supplyProducts
 */
export async function getSupplyDetailsHandler(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getCurrentSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json(
        { error: 'Доступ запрещен. Только администратор имеет доступ к приемкам' },
        { status: 403 }
      );
    }

    const { id } = await params;
    if (!id) {
      return NextResponse.json(
        { error: 'ID приемки не указан' },
        { status: 400 }
      );
    }

    const targetUrl = `https://api.umag.kz/rest/cabinet/opr/supplies/${id}?storeId=${STORE_ID}`;

    const doFetch = async (token: string) => {
      return await fetch(targetUrl, {
        method: 'GET',
        headers: {
          ...COMMON_HEADERS,
          authorization: token,
        },
      });
    };

    let token = await getUmagSessionToken();
    let response = await doFetch(token);

    if (response.status === 401 || response.status === 403) {
      token = await getUmagSessionToken(true);
      response = await doFetch(token);
    }

    if (!response.ok) {
      const errText = await response.text();
      return NextResponse.json(
        { error: `Ошибка Umag API (${response.status}): ${errText}` },
        { status: response.status }
      );
    }

    const data: UmagSupplyDetails = await response.json();

    // Enrich supply products with aliasList/weightAliasList (PLU codes) from catalog search,
    // because /opr/supplies/{id} omits aliases on product objects.
    if (Array.isArray(data.supplyProducts) && data.supplyProducts.length > 0) {
      try {
        const uniqueBarcodes = Array.from(
          new Set(
            data.supplyProducts
              .map((p) => String(p.barcode ?? '').trim())
              .filter(Boolean)
          )
        );

        const catalogByBarcode = new Map<
          string,
          {
            aliases?: string;
            aliasList?: string[];
            weightAliasList?: string[];
            type?: number;
            measureName?: string;
            wholesalePrice?: number;
          }
        >();

        const CHUNK_SIZE = 100;
        for (let i = 0; i < uniqueBarcodes.length; i += CHUNK_SIZE) {
          const chunk = uniqueBarcodes.slice(i, i + CHUNK_SIZE);
          const catalogRes = await fetch(
            `https://api.umag.kz/rest/cabinet/nom/product/search?storeId=${STORE_ID}`,
            {
              method: 'POST',
              headers: {
                ...COMMON_HEADERS,
                authorization: token,
              },
              body: JSON.stringify({
                barcodes: chunk.map((b) => (/^\d+$/.test(b) ? Number(b) : b)),
                first: 0,
                pageSize: chunk.length,
              }),
            }
          );

          if (catalogRes.ok) {
            const catalogData = (await catalogRes.json()) as {
              content?: Array<{
                barcode?: number | string;
                aliases?: string;
                aliasList?: string[];
                weightAliasList?: string[];
                type?: number;
                measureName?: string;
                wholesalePrice?: number;
              }>;
            };
            for (const item of catalogData.content || []) {
              const bc = String(item.barcode ?? '').trim();
              if (bc) {
                catalogByBarcode.set(bc, item);
              }
            }
          }
        }

        data.supplyProducts = data.supplyProducts.map((p) => {
          const bc = String(p.barcode ?? '').trim();
          const cat = catalogByBarcode.get(bc);
          if (!cat) return p;

          const resolvedAliases =
            cat.weightAliasList && cat.weightAliasList.length > 0
              ? cat.weightAliasList
              : cat.aliasList || [];

          return {
            ...p,
            product: p.product
              ? {
                  ...p.product,
                  aliases: cat.aliases,
                  aliasList: resolvedAliases,
                  weightAliasList: cat.weightAliasList || [],
                  measureName: cat.measureName,
                  ...(p.product.type === undefined && cat.type !== undefined ? { type: cat.type } : {}),
                }
              : {
                  id: p.id,
                  barcode: p.barcode,
                  name: p.draftName || 'Товар без названия',
                  type: cat.type,
                  aliases: cat.aliases,
                  aliasList: resolvedAliases,
                  weightAliasList: cat.weightAliasList || [],
                  measureName: cat.measureName,
                },
          };
        });
      } catch (enrichErr) {
        console.warn('[Supplies] Не удалось подгрузить PLU-коды из каталога:', enrichErr);
      }
    }

    return NextResponse.json(data);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Неизвестная ошибка';
    return NextResponse.json(
      { error: `Внутренняя ошибка сервера: ${msg}` },
      { status: 500 }
    );
  }
}
