import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { JobList, JobStatus, JobSummary } from '../api/jobs.ts';
import { EMPTY_FILTERS, filtersToQuery, type JobFilters } from '../lib/filters.ts';

/** Jobs per page in My jobs. */
export const JOBS_PER_PAGE = 25;

/** Part of the store that holds the job history. */
interface JobsState {
  /** The page of jobs shown. */
  items: JobSummary[];
  /** Jobs in each status, over all jobs (without filters). */
  counts: Record<JobStatus, number> | null;
  /** Jobs that match the filters, in all the pages. */
  total: number;
  /** Search, filters, order and page chosen by the user. */
  filters: JobFilters;
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
}

const initialState: JobsState = {
  items: [],
  counts: null,
  total: 0,
  filters: EMPTY_FILTERS,
  status: 'idle',
  error: null,
};

/** Action: asks the backend for one page of the jobs that match the filters (GET /api/jobs). */
export const fetchJobs = createAsyncThunk<JobList, JobFilters>(
  'jobs/fetchJobs',
  async (filters) => {
    const response = await fetch(`/api/jobs?${filtersToQuery(filters, JOBS_PER_PAGE)}`);
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    return (await response.json()) as JobList;
  },
);

const sameFilters = (a: JobFilters, b: JobFilters) => JSON.stringify(a) === JSON.stringify(b);

/** Reducer: computes the new state for each action. */
const jobsSlice = createSlice({
  name: 'jobs',
  initialState,
  reducers: {
    /** Some filters changed: back to the first page, unless the change is the page itself. */
    filtersChanged(state, action: PayloadAction<Partial<JobFilters>>) {
      state.filters = { ...state.filters, page: 1, ...action.payload };
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchJobs.pending, (state) => {
        // While refreshing an already loaded list, keep showing it
        if (state.status !== 'succeeded') state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchJobs.fulfilled, (state, action) => {
        // Ignore an answer for filters that are no longer selected
        if (!sameFilters(action.meta.arg, state.filters)) return;
        state.status = 'succeeded';
        state.items = action.payload.jobs;
        state.counts = action.payload.counts;
        state.total = action.payload.total ?? action.payload.jobs.length;
      })
      .addCase(fetchJobs.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.error.message ?? 'Unknown error';
      });
  },
});

export const { filtersChanged } = jobsSlice.actions;
export default jobsSlice.reducer;
