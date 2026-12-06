'use client';

import { Button } from '@udyamflow/ui';
import { Printer } from 'lucide-react';

export function PrintButton() {
  return (
    <Button variant="outline" onClick={() => window.print()} className="print:hidden">
      <Printer aria-hidden />
      Download or print PDF
    </Button>
  );
}
