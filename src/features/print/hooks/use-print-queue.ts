'use client';

import { useState } from 'react';
import { usePrintCart } from '../model/print-cart-store';
import { useTemplates, type PrintTemplate } from '@/features/templates';
import { sendToLocalPrinter, sendPdfToLocalPrinter } from '../api/printer';
import {
  generateLabelsPdf,
  downloadLabelsPdf,
  openLabelsPdfInNewTab,
} from '../lib/pdf-generator';
import type { PrintJobItem } from '../types';
import { toast } from 'sonner';

export function usePrintQueue() {
  const { items, totalLabelsCount, updateQuantity, removeItem, clearCart } = usePrintCart();
  const { data: templates, isLoading: isLoadingTemplates } = useTemplates();

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [previewItemIndex, setPreviewItemIndex] = useState<number>(0);
  const [isPrinting, setIsPrinting] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isSendingPdf, setIsSendingPdf] = useState(false);

  const defaultTemplate = templates?.find((t) => t.isDefault) || templates?.[0];
  const activeTemplate: PrintTemplate | undefined =
    (selectedTemplateId ? templates?.find((t) => t.id === selectedTemplateId) : undefined) ||
    defaultTemplate;
  const effectiveTemplateId = activeTemplate?.id || '';

  const getItemTemplate = (): PrintTemplate => {
    return activeTemplate as PrintTemplate;
  };

  const previewItem = items[previewItemIndex] || items[0];

  const handlePrint = async () => {
    if (items.length === 0) {
      toast.warning('Очередь печати пуста. Добавьте товары из каталога.');
      return;
    }

    if (!templates || templates.length === 0) {
      toast.error('Не найдены шаблоны печати.');
      return;
    }

    setIsPrinting(true);

    try {
      // Group items by their resolved template (for smooth batch printing)
      const groups = new Map<string, { template: PrintTemplate; items: PrintJobItem[] }>();

      for (const item of items) {
        const tpl = getItemTemplate();
        if (!tpl) continue;
        const existing = groups.get(tpl.id);
        if (existing) {
          existing.items.push(item);
        } else {
          groups.set(tpl.id, { template: tpl, items: [item] });
        }
      }

      for (const group of groups.values()) {
        const payload = {
          template: group.template,
          items: group.items.map((item) => ({
            barcode: item.barcode,
            name: item.name,
            price: item.price,
            measureName: item.measureName,
            quantity: item.quantity,
            plu: item.aliasList?.[0] || item.plu,
            aliasList: item.aliasList,
            isWeight: item.isWeight,
          })),
        };
        await sendToLocalPrinter(payload);
      }

      toast.success(
        `Задание отправлено на печать: ${totalLabelsCount} ценников (${items.length} позиций)!`
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Сбой соединения с сервисом печати';
      toast.error(msg, {
        duration: 7000,
        description:
          'Проверьте IP-адрес сервиса печати в настройках и убедитесь, что компьютер и телефон в одной сети Wi-Fi.',
      });
    } finally {
      setIsPrinting(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (items.length === 0 || !activeTemplate) return;
    setIsGeneratingPdf(true);
    try {
      await downloadLabelsPdf({
        template: activeTemplate,
        items,
        resolveTemplate: () => getItemTemplate(),
      });
      toast.success('PDF файл с ценниками успешно сгенерирован и скачан');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Ошибка создания PDF';
      toast.error(msg);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleOpenPdf = async () => {
    if (items.length === 0 || !activeTemplate) return;
    setIsGeneratingPdf(true);
    try {
      await openLabelsPdfInNewTab({
        template: activeTemplate,
        items,
        resolveTemplate: () => getItemTemplate(),
      });
      toast.success('PDF открыт в новой вкладке для просмотра и печати');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Ошибка создания PDF';
      toast.error(msg);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleSendPdfToService = async () => {
    if (items.length === 0) {
      toast.warning('Очередь печати пуста. Добавьте товары из каталога.');
      return;
    }
    if (!activeTemplate) {
      toast.error('Не выбран шаблон печати.');
      return;
    }

    setIsSendingPdf(true);
    try {
      toast.info('Формирование PDF документа для сервиса печати...');
      const doc = await generateLabelsPdf({
        template: activeTemplate,
        items,
        resolveTemplate: () => getItemTemplate(),
      });
      const rawUri = doc.output('datauristring');
      const pdfBase64 = rawUri.includes('base64,') ? rawUri.split('base64,')[1] : rawUri;

      const result = await sendPdfToLocalPrinter({
        pdfBase64,
        filename: `labels_${activeTemplate.widthMm}x${activeTemplate.heightMm}.pdf`,
      });

      toast.success(
        result.message || 'PDF файл успешно отправлен на печать!'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Ошибка отправки PDF в сервис печати';
      toast.error(msg, {
        duration: 7000,
        description: 'Проверьте настройки IP-адреса принтера и работу сервиса печати на компьютере.',
      });
    } finally {
      setIsSendingPdf(false);
    }
  };

  return {
    items,
    totalLabelsCount,
    updateQuantity,
    removeItem,
    clearCart,
    templates,
    isLoadingTemplates,
    selectedTemplateId: effectiveTemplateId,
    setSelectedTemplateId,
    previewItemIndex,
    setPreviewItemIndex,
    activeTemplate,
    previewItem,
    getItemTemplate,
    isPrinting,
    isGeneratingPdf,
    isSendingPdf,
    handlePrint,
    handleDownloadPdf,
    handleOpenPdf,
    handleSendPdfToService,
  };
}

