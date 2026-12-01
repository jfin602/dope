export const changeLockExplorerServicePath = '/services/dope/change-lock-explorer';

export interface ExplorerLockState {
    revision: number;
    explicit: boolean;
    inheritedFrom?: string;
}

/** Native developer controls only. The backend owns both state and the activation gate. */
export interface ChangeLockExplorerService {
    available(): Promise<boolean>;
    read(projectUri: string, relativePath: string): Promise<ExplorerLockState>;
    set(projectUri: string, relativePath: string, locked: boolean, expectedRevision: number): Promise<ExplorerLockState>;
}
