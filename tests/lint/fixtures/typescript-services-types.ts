import type * as ts from 'typescript';
declare const node: ts.Node, symbol: ts.Symbol;
node.getText(); // BAD
node.kind; // ok
node['getStart'](); // BAD
symbol.flags;
