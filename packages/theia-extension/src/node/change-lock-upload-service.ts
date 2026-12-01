import { injectable } from '@theia/core/shared/inversify';
import URI from '@theia/core/lib/common/uri';
import { FileUri } from '@theia/core/lib/common/file-uri';
import express = require('@theia/core/shared/express');
import { NodeFileUploadService } from '@theia/filesystem/lib/node/upload/node-file-upload-service';
import { ChangeLockAuthority } from '@dope/agent-core/lib/node/change-lock-authority';

@injectable()
export class ChangeLockUploadService extends NodeFileUploadService {
    protected override async handleFileUpload(request: express.Request, response: express.Response): Promise<void> {
        const fields = request.body;
        if (!request.file || typeof fields !== 'object' || typeof fields.uri !== 'string' ||
            new URI(fields.uri).scheme !== 'file' || fields.leaveInTemp)
            return super.handleFileUpload(request, response);
        try {
            await new ChangeLockAuthority().withAbsoluteMutation([FileUri.fsPath(fields.uri)],
                () => super.handleFileUpload(request, response));
        } catch (error) {
            response.status(403).send(error instanceof Error ? error.message : 'Change lock denied upload');
        }
    }
}
