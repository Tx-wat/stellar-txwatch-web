import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { NetworkEditField } from '../components/NetworkEditField';

vi.mock('@/lib/stellar', () => ({
  verifyContractOnNetwork: vi.fn(),
}));
import { verifyContractOnNetwork } from '@/lib/stellar';

const noop = vi.fn();

describe('NetworkEditField', () => {
  beforeEach(() => {
    noop.mockClear();
    (verifyContractOnNetwork as ReturnType<typeof vi.fn>).mockReset();
  });

  it('renders current network and Edit button', () => {
    render(<NetworkEditField currentNetwork="mainnet" onNetworkChange={noop} />);
    expect(screen.getByText('mainnet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Edit network/ })).toBeInTheDocument();
  });

  it('clicking Edit shows the select input', () => {
    render(<NetworkEditField currentNetwork="mainnet" onNetworkChange={noop} />);
    fireEvent.click(screen.getByRole('button', { name: /Edit network/ }));
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  it('shows caution warning when a different network is selected', () => {
    render(<NetworkEditField currentNetwork="mainnet" onNetworkChange={noop} />);
    fireEvent.click(screen.getByRole('button', { name: /Edit network/ }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'testnet' } });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByText(/Network change warning/)).toBeInTheDocument();
  });

  it('caution message is network-specific', () => {
    render(<NetworkEditField currentNetwork="mainnet" onNetworkChange={noop} />);
    fireEvent.click(screen.getByRole('button', { name: /Edit network/ }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'testnet' } });
    expect(screen.getByText(/Switching to Testnet/)).toBeInTheDocument();
  });

  it('clicking Keep current dismisses the warning without calling onNetworkChange', () => {
    render(<NetworkEditField currentNetwork="mainnet" onNetworkChange={noop} />);
    fireEvent.click(screen.getByRole('button', { name: /Edit network/ }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'testnet' } });
    fireEvent.click(screen.getByRole('button', { name: /Keep current/ }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(noop).not.toHaveBeenCalled();
  });

  it('clicking Switch calls onNetworkChange with the new network', async () => {
    (verifyContractOnNetwork as ReturnType<typeof vi.fn>).mockResolvedValue({ exists: true });
    render(<NetworkEditField currentNetwork="mainnet" onNetworkChange={noop} />);
    fireEvent.click(screen.getByRole('button', { name: /Edit network/ }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'testnet' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm switch to testnet/ }));
    await waitFor(() => expect(noop).toHaveBeenCalledWith('testnet'));
  });

  it('validates contract exists on new network before switching (issue #627)', async () => {
    (verifyContractOnNetwork as ReturnType<typeof vi.fn>).mockResolvedValue({ exists: true });
    render(<NetworkEditField currentNetwork="mainnet" onNetworkChange={noop} contractId="CABC123" />);
    fireEvent.click(screen.getByRole('button', { name: /Edit network/ }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'testnet' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm switch to testnet/ }));
    await waitFor(() => expect(noop).toHaveBeenCalledWith('testnet'));
    expect(verifyContractOnNetwork).toHaveBeenCalledWith('CABC123', 'testnet');
  });

  it('shows a warning and does not switch when contract is not found on new network', async () => {
    (verifyContractOnNetwork as ReturnType<typeof vi.fn>).mockResolvedValue({ exists: false });
    render(<NetworkEditField currentNetwork="mainnet" onNetworkChange={noop} contractId="CABC123" />);
    fireEvent.click(screen.getByRole('button', { name: /Edit network/ }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'testnet' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm switch to testnet/ }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.getByText(/Contract not found on testnet/)).toBeInTheDocument();
    expect(noop).not.toHaveBeenCalled();
  });

  it('blocks save with actionable messaging when verification fails', async () => {
    (verifyContractOnNetwork as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('RPC unavailable'));
    render(<NetworkEditField currentNetwork="mainnet" onNetworkChange={noop} contractId="CABC123" />);
    fireEvent.click(screen.getByRole('button', { name: /Edit network/ }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'testnet' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm switch to testnet/ }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.getByText(/could not be verified/i)).toBeInTheDocument();
    expect(screen.getByText(/retry/i)).toBeInTheDocument();
    expect(noop).not.toHaveBeenCalled();
  });

  it('lists the consequence set in the confirmation dialog', () => {
    render(<NetworkEditField currentNetwork="testnet" onNetworkChange={noop} contractId="CABC123" />);
    fireEvent.click(screen.getByRole('button', { name: /Edit network/ }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'mainnet' } });
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(/explorer links/i);
    expect(dialog).toHaveTextContent(/network passphrase/i);
    expect(dialog).toHaveTextContent(/alert history/i);
  });

  it('requires explicit confirmation for a mainnet target', async () => {
    (verifyContractOnNetwork as ReturnType<typeof vi.fn>).mockResolvedValue({ exists: true });
    render(<NetworkEditField currentNetwork="testnet" onNetworkChange={noop} contractId="CABC123" />);
    fireEvent.click(screen.getByRole('button', { name: /Edit network/ }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'mainnet' } });
    const confirmButton = screen.getByRole('button', { name: /Confirm switch to mainnet/ });
    expect(confirmButton).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: /I understand/i }));
    expect(confirmButton).toBeEnabled();
    fireEvent.click(confirmButton);
    await waitFor(() => expect(noop).toHaveBeenCalledWith('mainnet'));
    expect(verifyContractOnNetwork).toHaveBeenCalledWith('CABC123', 'mainnet');
  });

  it('does not switch to mainnet without explicit confirmation', async () => {
    (verifyContractOnNetwork as ReturnType<typeof vi.fn>).mockResolvedValue({ exists: true });
    render(<NetworkEditField currentNetwork="testnet" onNetworkChange={noop} contractId="CABC123" />);
    fireEvent.click(screen.getByRole('button', { name: /Edit network/ }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'mainnet' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm switch to mainnet/ }));
    expect(noop).not.toHaveBeenCalled();
    expect(verifyContractOnNetwork).not.toHaveBeenCalled();
  });

  it('passes updated metadata timestamps on successful change', async () => {
    (verifyContractOnNetwork as ReturnType<typeof vi.fn>).mockResolvedValue({ exists: true });
    const onNetworkChange = vi.fn();
    render(
      <NetworkEditField
        currentNetwork="mainnet"
        onNetworkChange={onNetworkChange}
        contractId="CABC123"
        updatedAt="2024-01-01T00:00:00.000Z"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Edit network/ }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'testnet' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm switch to testnet/ }));
    await waitFor(() => expect(onNetworkChange).toHaveBeenCalled());
    const [network, metadata] = onNetworkChange.mock.calls[0];
    expect(network).toBe('testnet');
    expect(metadata.updatedAt).not.toBe('2024-01-01T00:00:00.000Z');
    expect(new Date(metadata.updatedAt).getTime()).toBeGreaterThan(
      new Date('2024-01-01T00:00:00.000Z').getTime(),
    );
    expect(metadata.previousNetwork).toBe('mainnet');
  });

  it('uses the shared verification helper from lib/stellar', async () => {
    (verifyContractOnNetwork as ReturnType<typeof vi.fn>).mockResolvedValue({ exists: true });
    render(<NetworkEditField currentNetwork="mainnet" onNetworkChange={noop} contractId="CABC123" />);
    fireEvent.click(screen.getByRole('button', { name: /Edit network/ }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'testnet' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm switch to testnet/ }));
    await waitFor(() => expect(verifyContractOnNetwork).toHaveBeenCalledTimes(1));
  });

  it('does not show Edit button when disabled', () => {
    render(<NetworkEditField currentNetwork="mainnet" onNetworkChange={noop} disabled />);
    expect(screen.queryByRole('button', { name: /Edit network/ })).not.toBeInTheDocument();
  });

  it('Cancel button hides the select', () => {
    render(<NetworkEditField currentNetwork="mainnet" onNetworkChange={noop} />);
    fireEvent.click(screen.getByRole('button', { name: /Edit network/ }));
    fireEvent.click(screen.getByRole('button', { name: /Cancel network edit/ }));
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });
});
