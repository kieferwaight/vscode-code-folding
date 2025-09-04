import * as vscode from "vscode"
import { out } from "./output"

interface Header {
    line: number
    level: number
    blockLevel: number
}

class JsonHeadersFoldingProvider implements vscode.FoldingRangeProvider {
    private ranges: vscode.FoldingRange[] = []
    private headerStack: Header[] = []
    private readonly headerRegex = /^\s*\/\/\s*(#+)\s.*$/
    private readonly regionStartRegex = /^\s*\/\/\s*#\*.*$/
    private regionStart: number | null = null
    private blockLevel = 0

    provideFoldingRanges(
        document: vscode.TextDocument,
        context: vscode.FoldingContext,
        token: vscode.CancellationToken
    ): vscode.ProviderResult<vscode.FoldingRange[]> {
        this.initialize()
        out`Folding detection started for ${document.fileName}`

        for (let i = 0; i < document.lineCount; i++) {
            const line = document.lineAt(i)
            this.processLine(line, i)
        }

        this.finalize(document.lineCount)

        out`Folding detection finished for ${document.fileName}`
        return this.ranges
    }

    private initialize() {
        this.ranges = []
        this.headerStack = []
        this.regionStart = null
        this.blockLevel = 0
    }

    private processLine(line: vscode.TextLine, lineNumber: number) {
        this.updateBlockLevel(line.text, lineNumber)

        const headerMatch = this.headerRegex.exec(line.text)
        if (headerMatch) {
            this.handleHeader(headerMatch, lineNumber)
        }
 
        this.handleRegion(line.text, lineNumber)
    }

    private updateBlockLevel(text: string, lineNumber: number) {
        if (/{|\[/.test(text)) {
            this.blockLevel++
        }
        if (/}|\]/.test(text)) {
            this.blockLevel--
            this.closeHeadersInClosedBlock(lineNumber)
        }
    }

    private closeHeadersInClosedBlock(lineNumber: number) {
        while (this.headerStack.length > 0 && this.headerStack[this.headerStack.length - 1].blockLevel > this.blockLevel) {
            const lastHeader = this.headerStack.pop()
            if (lastHeader) {
                const endLine = lineNumber
                if (endLine > lastHeader.line) {
                    this.ranges.push(new vscode.FoldingRange(lastHeader.line, endLine - 1, vscode.FoldingRangeKind.Region))
                    out`Folding range for header level ${lastHeader.level} from line ${
                        lastHeader.line + 1
                    } to ${endLine + 1} (block close)`
                }
            }
        }
    }

    private handleHeader(match: RegExpExecArray, lineNumber: number) {
        const level = match[1].length
        out`Header level ${level} detected at line ${lineNumber + 1}`

        if (this.regionStart !== null) {
            out`Region folded from line ${this.regionStart + 1} to ${lineNumber}`
            this.ranges.push(new vscode.FoldingRange(this.regionStart, lineNumber - 1, vscode.FoldingRangeKind.Region))
            this.regionStart = null
        }

        this.closeHeadersOfSameOrHigherLevel(level, lineNumber)
        this.headerStack.push({ line: lineNumber, level, blockLevel: this.blockLevel })
    }

    private closeHeadersOfSameOrHigherLevel(level: number, lineNumber: number) {
        while (this.headerStack.length > 0 && this.headerStack[this.headerStack.length - 1].level >= level) {
            const lastHeader = this.headerStack.pop()
            if (lastHeader) {
                const endLine = lineNumber - 1
                if (endLine > lastHeader.line) {
                    this.ranges.push(new vscode.FoldingRange(lastHeader.line, endLine, vscode.FoldingRangeKind.Region))
                    out`Folding range for header level ${lastHeader.level} from line ${
                        lastHeader.line + 1
                    } to ${endLine + 1}`
                } 
            }
        }
    }

    private handleRegion(text: string, lineNumber: number) {
        if (this.regionStartRegex.test(text)) {
            out`Region start detected at line ${lineNumber + 1}`
            this.regionStart = lineNumber
        } else if (this.regionStart !== null && /^[\s]*[}\]]/.test(text)) {
            out`Region folded from line ${this.regionStart + 1} to ${lineNumber + 1}`
            this.ranges.push(new vscode.FoldingRange(this.regionStart, lineNumber, vscode.FoldingRangeKind.Region))
            this.regionStart = null
        }
    }

    private finalize(lineCount: number) {
        this.closeRemainingHeaders(lineCount)
        this.closeRemainingRegion(lineCount)
    }

    private closeRemainingHeaders(lineCount: number) {
        while (this.headerStack.length > 0) {
            const lastHeader = this.headerStack.pop()
            if (lastHeader) {
                const endLine = lineCount - 1
                if (endLine > lastHeader.line) {
                    this.ranges.push(new vscode.FoldingRange(lastHeader.line, endLine, vscode.FoldingRangeKind.Region))
                    out`Folding range for header level ${lastHeader.level} from line ${
                        lastHeader.line + 1
                    } to end of file`
                }
            }
        }
    }

    private closeRemainingRegion(lineCount: number) {
        if (this.regionStart !== null) {
            out`Region folded from line ${this.regionStart + 1} to end of file (${lineCount})`
            this.ranges.push(new vscode.FoldingRange(this.regionStart, lineCount - 1, vscode.FoldingRangeKind.Region))
        }
    }
}

const jsonHeadersFoldingProvider = vscode.languages.registerFoldingRangeProvider(
    { language: "jsonc" },
    new JsonHeadersFoldingProvider()
)

export default jsonHeadersFoldingProvider
