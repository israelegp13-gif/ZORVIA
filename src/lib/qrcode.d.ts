declare class QRCode {
  constructor(element: HTMLElement, options: {
    text: string;
    width: number;
    height: number;
    colorDark: string;
    colorLight: string;
    correctLevel: number;
    useSVG?: boolean;
  });
  clear(): void;
  makeCode(text: string): void;
  static CorrectLevel: { L: number; M: number; Q: number; H: number };
}
export default QRCode;
