'use client';

import React from 'react';
import type { PrintTemplate } from '@/features/templates';
import type { PrintJobItem } from '../../types';
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@/shared/ui';
import { Sliders, Eye } from 'lucide-react';
import { LabelLivePreview, isWeightProduct } from '@/features/templates';

interface PrintPreviewCardProps {
  templates?: PrintTemplate[];
  isLoadingTemplates: boolean;
  activeTemplate?: PrintTemplate;
  previewItem?: PrintJobItem;
  selectedTemplateId?: string;
  onSelectTemplateId: (id: string) => void;
}

export function PrintPreviewCard({
  templates,
  isLoadingTemplates,
  activeTemplate,
  previewItem,
  selectedTemplateId = '',
  onSelectTemplateId,
}: PrintPreviewCardProps) {
  return (
    <div className="flex flex-col gap-5">
      {/* Template Selection Card */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Sliders className="size-4 text-primary" />
            Шаблон ценника
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {isLoadingTemplates ? (
            <Skeleton className="h-10 w-full rounded-xl" />
          ) : (
            <Select
              value={selectedTemplateId || activeTemplate?.id || ''}
              onValueChange={onSelectTemplateId}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Выберите шаблон..." />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {templates?.map((t) => {
                    const hasBothViews =
                      (Boolean(t.config?.pieceElements) && Boolean(t.config?.weightElements)) ||
                      t.config?.targetType === 'all';
                    const isWeight =
                      !hasBothViews &&
                      (t.config?.targetType === 'weight' || t.name.toLowerCase().includes('весов'));
                    const icon = hasBothViews ? '🏷️⚖️ ' : isWeight ? '⚖️ ' : '🏷️ ';

                    return (
                      <SelectItem key={t.id} value={t.id}>
                        {icon}{t.name} ({t.widthMm}×{t.heightMm} мм)
                        {t.isDefault ? ' [Основной]' : ''}
                      </SelectItem>
                    );
                  })}
                </SelectGroup>
              </SelectContent>
            </Select>
          )}
        </CardContent>
      </Card>

      {/* Live Preview Card */}
      <Card>
        <CardHeader className="pb-2 flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Eye className="size-4 text-primary" />
            Предпросмотр ценника
          </CardTitle>
          {activeTemplate && (
            <Badge variant="secondary" className="font-mono text-xs">
              {activeTemplate.widthMm} × {activeTemplate.heightMm} мм
            </Badge>
          )}
        </CardHeader>
        <CardContent className="pt-0">
          <div className="label-preview-container min-h-[200px]">
            {activeTemplate ? (
              <LabelLivePreview
                widthMm={activeTemplate.widthMm}
                heightMm={activeTemplate.heightMm}
                config={activeTemplate.config}
                product={
                  previewItem
                    ? {
                        name: previewItem.name,
                        price: previewItem.price,
                        barcode: previewItem.barcode,
                        measureName: previewItem.measureName,
                        plu: previewItem.aliasList?.[0] || previewItem.plu,
                        aliasList: previewItem.aliasList,
                        isWeight: isWeightProduct(previewItem),
                      }
                    : undefined
                }
                showControls={false}
                showInfoBadge={false}
                isInteractive={false}
              />
            ) : (
              <div className="text-xs text-muted-foreground">
                Выберите шаблон для предпросмотра
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
