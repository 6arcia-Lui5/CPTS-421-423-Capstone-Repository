import { useState } from 'react';
import { Download } from 'lucide-react';
import { recordEpiDoc } from '../../lib/epidoc';

export default function EpiDocDownload({ record }) {
  const [error, setError] = useState('');
  function download() {
    try {
      const file = new Blob([recordEpiDoc(record)], { type: 'application/tei+xml;charset=utf-8' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = `artifact-${record.id}.xml`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setError('');
    } catch (failure) {
      setError(failure.message);
    }
  }
  return <div>
    <button type="button" className="btn btn-sm btn-ghost" onClick={download}><Download size={16} aria-hidden="true" />Download EpiDoc XML</button>
    {error && <p role="alert" className="text-error text-sm">{error}</p>}
  </div>;
}
