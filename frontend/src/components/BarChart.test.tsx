import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BarChart } from './BarChart.tsx';

const series = [
  { key: 'completed', label: 'Completed', color: '#059669' },
  { key: 'errors', label: 'With errors', color: '#ef4444' },
];

const days = [
  { date: '2026-12-13', values: { completed: 2, errors: 1 } },
  { date: '2026-12-14', values: { completed: 0, errors: 0 } },
];

describe('BarChart', () => {
  it('names every series in a legend, so colour is not the only clue', () => {
    render(<BarChart title="Jobs per day" series={series} days={days} />);

    const legend = screen.getAllByRole('list')[0];
    expect(within(legend).getByText('Completed')).toBeInTheDocument();
    expect(within(legend).getByText('With errors')).toBeInTheDocument();
  });

  it('shows the values of a day when the bar is hovered or focused', () => {
    render(<BarChart title="Jobs per day" series={series} days={days} />);
    const bar = screen.getByRole('img', { name: /13 Dec/ });

    fireEvent.mouseEnter(bar);
    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toHaveTextContent('13 Dec');
    expect(tooltip).toHaveTextContent('Completed: 2');
    expect(tooltip).toHaveTextContent('With errors: 1');

    fireEvent.blur(bar);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    fireEvent.focus(screen.getByRole('img', { name: /14 Dec/ }));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Completed: 0');
  });

  it('repeats the data in a table for screen readers, with the given format', () => {
    render(
      <BarChart
        title="GPU time per day"
        series={[{ key: 'gpuMs', label: 'GPU time', color: '#5b3fd6' }]}
        format={(ms) => `${ms / 1000} s`}
        days={[{ date: '2026-12-14', values: { gpuMs: 4000 } }]}
      />,
    );

    const table = screen.getByRole('table', { name: 'GPU time per day' });
    expect(within(table).getByText('4 s')).toBeInTheDocument();
    // A single series needs no legend
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
